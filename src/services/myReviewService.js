import { apiClient } from './apiClient';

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
