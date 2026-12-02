import { apiClient } from '../apiClient';
import { enc } from './constants';

// =====================================================================
// ĐÁNH GIÁ SẢN PHẨM CỦA SHOP — API thật
// GET /shops/{shopId}/reviews?rating=&limit=&offset= trả đánh giá toàn shop.
// Trả lời:
//   PUT /shops/{shopId}/reviews/{reviewId}/reply           { reply } -> ReviewResponse (gửi lại = sửa)
// =====================================================================

export async function getShopReviews(shopId) {
  const firstPage = await apiClient.get(`/shops/${enc(shopId)}/reviews?limit=100&offset=0`, { auth: false });
  const items = [...(firstPage?.items ?? [])];
  let page = firstPage;
  while (page?.hasMore) {
    page = await apiClient.get(`/shops/${enc(shopId)}/reviews?limit=100&offset=${items.length}`, { auth: false });
    items.push(...(page?.items ?? []));
  }
  return {
    ...firstPage,
    items,
    limit: items.length,
    offset: 0,
    hasMore: false,
  };
}

export function replyReview(shopId, reviewId, reply) {
  return apiClient.put(`/shops/${enc(shopId)}/reviews/${enc(reviewId)}/reply`, { reply: reply.trim() });
}
