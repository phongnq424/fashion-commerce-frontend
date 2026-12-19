import { apiClient } from './apiClient';

// =====================================================================
// ĐƠN HÀNG CỦA TÔI (người mua) — API thật
//   GET  /orders?limit=&offset=         -> SliceResponse<OrderSummaryResponse>
//   GET  /orders/{orderId}              -> OrderResponse (shops[] = các shop order, mỗi shop 1 kiện)
//   POST /orders/{orderId}/cancel       -> OrderResponse  (body { reason } hoặc rỗng)
// =====================================================================

export const ORDERS_PAGE_SIZE = 20;

export function getMyOrders({ limit = ORDERS_PAGE_SIZE, offset = 0 } = {}) {
  return apiClient.get(`/orders?limit=${limit}&offset=${offset}`);
}

export function getMyOrder(orderId) {
  return apiClient.get(`/orders/${encodeURIComponent(orderId)}`);
}

export function cancelMyOrder(orderId, reason) {
  const text = reason?.trim();
  return apiClient.post(`/orders/${encodeURIComponent(orderId)}/cancel`, text ? { reason: text } : {});
}

// Hủy đơn: KHÔNG tự suy từ trạng thái. Backend tính cờ `cancellable` (đơn PENDING_PAYMENT/CONFIRMED
// và chưa shop nào nhận đơn) trong cả OrderResponse lẫn OrderSummaryResponse, cùng luật với API hủy.
export const isOrderCancellable = (order) => order?.cancellable === true;
// The backend checks delivery, buyer confirmation, active returns and shipping disputes.
export const isReceiptConfirmable = (shopOrder) => shopOrder?.receiptConfirmable === true;
// Đánh giá: chỉ dòng hàng của shop order đã giao
export const REVIEWABLE_SHOP_ORDER_STATUSES = ['DELIVERED', 'COMPLETED'];
// Trả hàng: KHÔNG tự suy từ trạng thái. Mỗi shop order có returnable + returnDeadlineAt do Backend tính
// (hạn chốt lúc hãng báo đã giao; người mua xác nhận nhận hàng thì hết quyền trả; đã trả hết thì thôi).

/**
 * Người mua xác nhận đã nhận hàng của 1 đơn shop đã được hãng báo giao (DELIVERED -> COMPLETED).
 * POST /orders/{orderId}/shop-orders/{shopOrderId}/confirm-received -> OrderResponse
 * Không có yêu cầu trả hàng đang mở. Sau khi xác nhận, thời hạn khiếu nại kết thúc và đơn đủ điều kiện giải ngân.
 */
export function confirmReceived(orderId, shopOrderId) {
  return apiClient.post(`/orders/${encodeURIComponent(orderId)}/shop-orders/${encodeURIComponent(shopOrderId)}/confirm-received`);
}
