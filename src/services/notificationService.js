import { apiClient } from './apiClient';

// =====================================================================
// THÔNG BÁO — theo backend:
//   GET   /notifications?unreadOnly=&limit=&offset=  -> SliceResponse<NotificationResponse>
//   GET   /notifications/unread-count                -> { unreadCount }
//   PATCH /notifications/{id}/read                   -> NotificationResponse
//   POST  /notifications/read-all                    -> 204
// =====================================================================

export function getNotifications({ unreadOnly = false, limit = 20, offset = 0 } = {}) {
  return apiClient.get(`/notifications?unreadOnly=${unreadOnly}&limit=${limit}&offset=${offset}`);
}

export async function getUnreadCount() {
  const result = await apiClient.get('/notifications/unread-count');
  return result?.unreadCount ?? 0;
}

export function markNotificationRead(notificationId) {
  return apiClient.patch(`/notifications/${encodeURIComponent(notificationId)}/read`);
}

export function markAllNotificationsRead() {
  return apiClient.post('/notifications/read-all');
}

// Bấm vào thông báo -> mở trang liên quan (dựa trên payload backend gửi kèm)
export function getNotificationLink(notification) {
  const payload = notification?.payload ?? {};
  const type = notification?.type ?? '';
  const shopQuery = payload.shopId ? `?shopId=${encodeURIComponent(payload.shopId)}` : '';
  if (typeof payload.targetPath === 'string' && /^\/(?![\\/])/.test(payload.targetPath)) return payload.targetPath;
  if (payload.returnId) {
    const seller = ['RETURN_REQUESTED', 'RETURN_CANCELLED', 'RETURN_DISPATCHED'].includes(type);
    return seller ? `/seller/returns/${encodeURIComponent(payload.returnId)}${shopQuery}`
      : `/account/returns/${encodeURIComponent(payload.returnId)}`;
  }
  if (type.startsWith('SHOP_PAYOUT_')) return `/seller/finance${shopQuery}`;
  // Thông báo gửi cho shop: đánh giá mới -> trang Đánh giá; sự cố vận đơn -> chi tiết đơn của shop
  if (type === 'REVIEW_CREATED') return `/seller/reviews${shopQuery}`;
  if (type.startsWith('SHIPMENT_') && payload.shopOrderId) return `/seller/orders/${encodeURIComponent(payload.shopOrderId)}${shopQuery}`;
  if (type.startsWith('SELLER_ONBOARDING_')) return '/seller/register/status';
  if (type.startsWith('SHOP_MEMBER_') || type.startsWith('SHOP_OWNERSHIP_')) return '/seller/invitations';
  if (type === 'ORDER_PAID' && payload.shopOrderId) return `/seller/orders/${encodeURIComponent(payload.shopOrderId)}${shopQuery}`;
  if (payload.orderId) return `/account/orders/${encodeURIComponent(payload.orderId)}`;
  if (payload.productId) return `/product/${encodeURIComponent(payload.productId)}${type.startsWith('REVIEW') ? '#reviews' : ''}`;
  return null;
}

// Nhóm thông báo để chọn icon
export function getNotificationIcon(type = '') {
  if (type.startsWith('RETURN') || type.startsWith('COD_REFUND')) return 'refresh';
  if (type.startsWith('ORDER') || type.startsWith('SHIPMENT')) return 'truck';
  if (type.startsWith('REVIEW')) return 'star';
  if (type.startsWith('PRODUCT')) return 'shield';
  return 'info';
}
