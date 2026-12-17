import { STORAGE_KEYS } from '../constants/storageKeys';
import { squareImageDataUrl } from '../utils/imageFile';

// =====================================================================
// ẢNH ĐẠI DIỆN của người mua.
// Backend CHƯA có trường ảnh đại diện (AccountResponse / PATCH /users/me không có avatarKey), nên tạm lưu
// ảnh (đã cắt vuông 256×256, ~20–40KB) trong localStorage của trình duyệt, RIÊNG cho từng tài khoản.
// -> Đổi ảnh chỉ thấy trên trình duyệt này. Khi Backend có avatarKey/avatarUrl, sửa 3 hàm dưới đây
//    (tải ảnh bằng services/uploadService.js rồi PATCH /users/me { avatarKey }).
// =====================================================================

const keyFor = (userKey) => `${STORAGE_KEYS.avatarPrefix}${userKey}`;

export function readAvatar(userKey) {
  if (!userKey) return null;
  try {
    return localStorage.getItem(keyFor(userKey));
  } catch {
    return null;
  }
}

// file: ảnh chọn từ máy -> trả về data URL đã lưu. Lỗi: ImageFileError (IMAGE_TYPE | IMAGE_TOO_LARGE | ...)
export async function saveAvatar(userKey, file) {
  const dataUrl = await squareImageDataUrl(file);
  try {
    localStorage.setItem(keyFor(userKey), dataUrl);
  } catch {
    // Bộ nhớ trình duyệt đầy / chế độ ẩn danh: vẫn hiện ảnh trong phiên này
  }
  return dataUrl;
}

export function removeAvatar(userKey) {
  try {
    localStorage.removeItem(keyFor(userKey));
  } catch {
    // bỏ qua
  }
}
