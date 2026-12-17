import { apiClient } from './apiClient';

const PAGE_SIZE = 5;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uploadReviewImage(orderItemId, file) {
  const body = new FormData();
  body.append('file', file);
  return apiClient.post(`/order-items/${encodeURIComponent(orderItemId)}/review-images`, body);
}

const toView = (review) => ({
  id: review.id,
  name: review.buyerDisplayName || '—',
  rating: review.rating,
  title: review.title,
  comment: review.body ?? '',
  mediaKeys: review.mediaKeys ?? [],
  mediaUrls: review.mediaUrls ?? [],
  date: review.createdAt,
  sellerReply: review.sellerReply,
  sellerRepliedAt: review.sellerRepliedAt,
});

export async function getReviews(product, { rating = 0, page = 1 } = {}) {
  if (!UUID_PATTERN.test(String(product.id))) return { average: 0, total: 0, breakdown: {}, items: [], hasMore: false };
  const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  if (rating) query.set('rating', String(rating));
  const data = await apiClient.get(`/products/${encodeURIComponent(product.id)}/reviews?${query}`, { auth: false });
  return {
    average: data.summary.averageRating,
    total: data.summary.count,
    breakdown: data.summary.breakdown,
    items: data.items.map(toView),
    hasMore: Boolean(data.hasMore),
  };
}
