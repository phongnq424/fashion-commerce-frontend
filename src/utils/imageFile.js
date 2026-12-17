// Xử lý ảnh chọn từ máy (input type="file") ngay trên trình duyệt, trước khi tải lên / lưu lại.

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // ảnh gốc tối đa 10MB (sau khi nén còn nhỏ hơn nhiều)

// Lỗi kèm mã (code) để giao diện đổi thành câu dễ hiểu
export class ImageFileError extends Error {
  constructor(code) {
    super(code);
    this.name = 'ImageFileError';
    this.code = code;
  }
}

export function validateImageFile(file) {
  if (!file || !ACCEPTED_IMAGE_TYPES.includes(file.type)) throw new ImageFileError('IMAGE_TYPE');
  if (file.size > MAX_IMAGE_BYTES) throw new ImageFileError('IMAGE_TOO_LARGE');
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageFileError('IMAGE_UNREADABLE'));
    };
    image.src = url;
  });
}

function drawToCanvas(image, { sx = 0, sy = 0, sw, sh, width, height }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // ảnh PNG nền trong suốt -> nền trắng khi đổi sang JPEG
  context.fillRect(0, 0, width, height);
  context.drawImage(image, sx, sy, sw ?? image.naturalWidth, sh ?? image.naturalHeight, 0, 0, width, height);
  return canvas;
}

/**
 * Thu nhỏ ảnh (cạnh dài tối đa maxSize px) và nén JPEG -> Blob. Dùng cho ảnh minh chứng / ảnh đánh giá.
 */
export async function compressImage(file, { maxSize = 1600, quality = 0.85 } = {}) {
  validateImageFile(file);
  const image = await loadImage(file);
  const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = drawToCanvas(image, {
    width: Math.max(1, Math.round(image.naturalWidth * scale)),
    height: Math.max(1, Math.round(image.naturalHeight * scale)),
  });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new ImageFileError('IMAGE_UNREADABLE');
  return blob;
}

/**
 * Cắt ảnh vuông ở giữa + thu nhỏ còn size×size -> data URL JPEG (~15–40KB). Dùng cho ảnh đại diện.
 */
export async function squareImageDataUrl(file, { size = 256, quality = 0.88 } = {}) {
  validateImageFile(file);
  const image = await loadImage(file);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const canvas = drawToCanvas(image, {
    sx: (image.naturalWidth - side) / 2,
    sy: (image.naturalHeight - side) / 2,
    sw: side,
    sh: side,
    width: size,
    height: size,
  });
  return canvas.toDataURL('image/jpeg', quality);
}
