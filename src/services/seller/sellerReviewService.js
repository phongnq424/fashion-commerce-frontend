import { apiClient } from '../apiClient';
import { enc } from './constants';
import { getAllShopProducts } from './sellerProductService';

// =====================================================================
// ĐÁNH GIÁ SẢN PHẨM CỦA SHOP — API thật
// GET /shops/{shopId}/reviews?rating=&limit=&offset= trả đánh giá toàn shop.
// Trả lời:
//   PUT /shops/{shopId}/reviews/{reviewId}/reply           { reply } -> ReviewResponse (gửi lại = sửa)
// =====================================================================

export async function getShopReviews(shopId) {
  const [products, firstPage] = await Promise.all([
    getAllShopProducts(shopId),
    apiClient.get(`/shops/${enc(shopId)}/reviews?limit=100&offset=0`, { auth: false }),
  ]);
  const items = [...(firstPage?.items ?? [])];
  let page = firstPage;
  while (page?.hasMore) {
    page = await apiClient.get(`/shops/${enc(shopId)}/reviews?limit=100&offset=${items.length}`, { auth: false });
    items.push(...(page?.items ?? []));
  }
  const productById = new Map((products?.items ?? []).map((product) => [product.id, product]));
  return {
    ...firstPage,
    items: items.map((review) => {
      const product = productById.get(review.productId);
      return {
        ...review,
        productName: product?.name ?? review.productId,
        productImageUrl: product?.primaryImageUrl ?? null,
      };
    }),
    limit: items.length,
    offset: 0,
    hasMore: false,
  };
}

export function replyReview(shopId, reviewId, reply) {
  return apiClient.put(`/shops/${enc(shopId)}/reviews/${enc(reviewId)}/reply`, { reply: reply.trim() });
}
