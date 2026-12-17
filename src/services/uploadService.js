import { compressImage } from '../utils/imageFile';

// =====================================================================
// TẢI ẢNH TỪ MÁY LÊN -> trả về ĐƯỜNG LINK ảnh để gửi vào các field *Keys của Backend
// (evidenceKeys khi trả hàng, mediaKeys khi đánh giá...).
//
// Backend hiện CHƯA có API upload: contract cho phép gửi URL http/https (tối đa 500 ký tự) vào các field *Key.
// Nên FE tự tải ảnh lên chỗ lưu ảnh rồi gửi link, theo thứ tự:
//   1. Cloudinary — nếu .env có VITE_CLOUDINARY_CLOUD_NAME + VITE_CLOUDINARY_UPLOAD_PRESET (preset loại "Unsigned")
//   2. BE giả (npm run mock / npm run demo) — route riêng POST /__mock/uploads, lưu ở mock-server/.data/uploads
//   3. Không có chỗ nào -> lỗi UPLOAD_NOT_CONFIGURED (giao diện báo cho người dùng)
// Khi Backend có API upload thật, chỉ cần sửa hàm uploadImage() ở file này.
// =====================================================================

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
const CLOUD_FOLDER = import.meta.env.VITE_CLOUDINARY_FOLDER ?? 'fashion-commerce';

export class UploadError extends Error {
  constructor(code, options) {
    super(code, options);
    this.name = 'UploadError';
    this.code = code;
  }
}

async function uploadToCloudinary(blob) {
  const form = new FormData();
  form.append('file', blob, 'image.jpg');
  form.append('upload_preset', UPLOAD_PRESET);
  if (CLOUD_FOLDER) form.append('folder', CLOUD_FOLDER);
  let response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/image/upload`, {
      method: 'POST',
      body: form,
    });
  } catch (cause) {
    throw new UploadError('NETWORK_ERROR', { cause });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.secure_url) throw new UploadError('UPLOAD_FAILED');
  return data.secure_url;
}

async function uploadToMockServer(blob) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/__mock/uploads`, {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'image/jpeg' },
      body: blob,
    });
  } catch (cause) {
    throw new UploadError('NETWORK_ERROR', { cause });
  }
  // Backend thật không có route này -> chưa có chỗ lưu ảnh
  if (response.status === 404 || response.status === 405) throw new UploadError('UPLOAD_NOT_CONFIGURED');
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.url) throw new UploadError('UPLOAD_FAILED');
  return data.url;
}

/**
 * Nén ảnh (cạnh dài ≤ 1600px, JPEG) rồi tải lên. Trả về URL ảnh.
 * Lỗi: ImageFileError (IMAGE_TYPE | IMAGE_TOO_LARGE | IMAGE_UNREADABLE)
 *      UploadError (UPLOAD_NOT_CONFIGURED | UPLOAD_FAILED | NETWORK_ERROR)
 */
export async function uploadImage(file) {
  const blob = await compressImage(file);
  if (CLOUD_NAME && UPLOAD_PRESET) return uploadToCloudinary(blob);
  return uploadToMockServer(blob);
}
