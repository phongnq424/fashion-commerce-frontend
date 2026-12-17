import { apiClient } from './apiClient';
import { readAuthSession } from './authSession';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { squareImageDataUrl } from '../utils/imageFile';

// Ảnh nằm trên Cloudinary; database tài khoản giữ avatarKey. Không lưu nội dung ảnh mới vào localStorage.
function imageBlob(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? '');
  if (!match || match[2].length > 7_000_000) throw new Error('Invalid avatar image');
  const binary = atob(match[2]);
  return new Blob([Uint8Array.from(binary, (char) => char.charCodeAt(0))], { type: match[1] });
}

function upload(dataUrl, onlyIfEmpty = false) {
  const body = new FormData();
  body.append('file', imageBlob(dataUrl), 'avatar.jpg');
  return apiClient.post(`/users/me/avatar${onlyIfEmpty ? '?onlyIfEmpty=true' : ''}`, body);
}

export async function saveAvatar(file) {
  return upload(await squareImageDataUrl(file));
}

export function removeAvatar() {
  return apiClient.delete('/users/me/avatar');
}

export function clearLegacyAvatar(userId) {
  try { localStorage.removeItem(`${STORAGE_KEYS.avatarPrefix}${userId}`); } catch { /* không ảnh hưởng ảnh server */ }
}

// Chuyển ảnh cũ của đúng tài khoản sau khi phiên được backend xác thực.
export async function migrateLegacyAvatar(userId) {
  if (readAuthSession()?.user?.id !== userId) return null;
  let old;
  try { old = localStorage.getItem(`${STORAGE_KEYS.avatarPrefix}${userId}`); } catch { return null; }
  if (!old) return null;
  const result = await upload(old, true);
  clearLegacyAvatar(userId);
  return result;
}
