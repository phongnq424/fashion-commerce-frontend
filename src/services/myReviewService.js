import { apiClient } from './apiClient';
import { compressImage } from '../utils/imageFile';

/**
 * Tải 1 ảnh đánh giá lên Backend (Backend lưu vào Cloudinary của hệ thống).
 * POST /order-items/{orderItemId}/review-images (multipart, field "file") -> { storageKey, url }
 * Trả về { key, url }: key gửi vào mediaKeys, url để xem trước.
 */
export async function uploadReviewImage(orderItemId, file) {
  const blob = await compressImage(file); // JPEG, cạnh dài ≤ 1600px -> hợp giới hạn 5MB của Backend
  const body = new FormData();
  body.append('file', blob, 'review.jpg');
  const media = await apiClient.post(`/order-items/${encodeURIComponent(orderItemId)}/review-images`, body);
  return { key: media.storageKey, url: media.url };
}

// The server is the source of truth, including reviews written on another device.
export function getOrderReviews(orderId) {
  return apiClient.get(`/orders/${encodeURIComponent(orderId)}/reviews`);
}

const toRequest = ({ rating, title, body, mediaKeys }) => ({
  rating,
  title: title?.trim() || null,
  body: body?.trim() || null,
  mediaKeys: mediaKeys?.length ? mediaKeys : null,
});
export function createReview(orderItemId, data) {
  return apiClient.post(`/order-items/${encodeURIComponent(orderItemId)}/review`, toRequest(data));
}
export function updateReview(reviewId, data) {
  return apiClient.put(`/reviews/${encodeURIComponent(reviewId)}`, toRequest(data));
}
