import { apiClient } from '../apiClient';
import { enc, fetchAllSlices, MAX_PAGE } from './constants';

// =====================================================================
// ĐƠN HÀNG CỦA SHOP — API thật
//   GET  /shops/{shopId}/orders?status=&limit=&offset=      -> SliceResponse<ShopOrderSummaryResponse>
//   GET  /shops/{shopId}/orders/{shopOrderId}               -> ShopOrderDetailResponse
//   POST .../{id}/confirm        { sellerNote? }            PENDING_CONFIRMATION -> PROCESSING
//   POST .../{id}/ready-to-ship                             PROCESSING -> READY_TO_SHIP
//   POST .../{id}/cancel         { reason }                 hoàn kho
//
// VẬN CHUYỂN (shop chỉ tạo yêu cầu, xem trạng thái và báo sai lệch — không tự xác nhận giao/COD):
//   GET  /shipping/modes                                    -> [{ mode, available, sandbox, description }]
//   POST .../{id}/shipping-quote    ParcelRequest           -> { mode, feeMinor, estimatedDeliveryAt, sandbox }
//   POST .../{id}/shipping-request  ParcelRequest           -> ShopOrderDetailResponse (idempotent; 503 = thử lại an toàn)
//   GET  .../{id}/shipping-state                            -> ShipmentStateResponse
//   POST .../{id}/shipping-dispute  { reason }              -> DisputeResponse
//   GET  /shops/{shopId}/shipping-disputes?limit=&offset=   -> DisputeResponse[]
// ParcelRequest = { mode: MOCK|MANUAL|GHN_STAGING, carrierCode, weightGram, lengthCm, widthCm, heightCm,
//                   ghnToWardIdV2? | (ghnToDistrictId? + ghnToWardCode?), trackingNumber? (bắt buộc với MANUAL) }
// Đơn chuyển SHIPPED khi hãng báo đã lấy hàng, DELIVERED khi hãng báo giao xong, COMPLETED khi người mua xác nhận
// hoặc hết hạn khiếu nại — tất cả do hệ thống, không phải shop.
// ShopOrderSummaryResponse chỉ có: id, orderId, orderNumber, shopOrderNumber, status, paymentMethod,
// currency, totalMinor, itemCount, placedAt, updatedAt (không có người nhận / ảnh -> xem ở trang chi tiết).
// =====================================================================

export const SHOP_ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PENDING_CONFIRMATION',
  'PROCESSING',
  'READY_TO_SHIP',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'RETURNED',
];
export const CANCELLABLE = ['PENDING_CONFIRMATION', 'PROCESSING', 'READY_TO_SHIP'];
// Only the simulator is offered in the UI; other providers remain supported by the backend.
export const SHIPPING_MODES = ['MOCK'];

const list = (shopId) => `/shops/${enc(shopId)}/orders`;
const path = (shopId, shopOrderId) => `/shops/${enc(shopId)}/orders/${enc(shopOrderId)}`;

export function getShopOrders(shopId, { status = '', limit = MAX_PAGE, offset = 0 } = {}) {
  const query = new URLSearchParams({ limit: String(Math.min(limit, MAX_PAGE)), offset: String(offset) });
  if (status) query.set('status', status);
  return apiClient.get(`${list(shopId)}?${query}`);
}

// Follow all backend pages for lists and statistics.
export function getAllShopOrders(shopId, { status = '' } = {}) {
  return fetchAllSlices(({ limit, offset }) => getShopOrders(shopId, { status, limit, offset }));
}

export function getShopOrder(shopId, shopOrderId) {
  return apiClient.get(path(shopId, shopOrderId));
}

export function confirmShopOrder(shopId, shopOrderId, sellerNote) {
  return apiClient.post(`${path(shopId, shopOrderId)}/confirm`, { sellerNote: sellerNote?.trim() || null });
}

export function markReadyToShip(shopId, shopOrderId) {
  return apiClient.post(`${path(shopId, shopOrderId)}/ready-to-ship`);
}

export function cancelShopOrder(shopId, shopOrderId, reason) {
  return apiClient.post(`${path(shopId, shopOrderId)}/cancel`, { reason: reason.trim() });
}

const optionalInt = (value) => (value === '' || value == null ? null : Number(value));

/** Chuẩn hoá form gói hàng thành ParcelRequest của Backend. */
export function toParcelRequest(form) {
  const ghn = form.mode === 'GHN_STAGING';
  return {
    mode: form.mode,
    carrierCode: form.carrierCode,
    weightGram: Number(form.weightGram),
    lengthCm: Number(form.lengthCm),
    widthCm: Number(form.widthCm),
    heightCm: Number(form.heightCm),
    ghnToWardIdV2: ghn ? optionalInt(form.ghnToWardIdV2) : null,
    ghnToDistrictId: ghn ? optionalInt(form.ghnToDistrictId) : null,
    ghnToWardCode: ghn ? form.ghnToWardCode?.trim() || null : null,
    trackingNumber: form.mode === 'MANUAL' ? form.trackingNumber?.trim() || null : null,
  };
}

export async function getShippingModes() {
  const modes = await apiClient.get('/shipping/modes');
  return modes.filter((mode) => SHIPPING_MODES.includes(mode.mode));
}

export function quoteShipping(shopId, shopOrderId, form) {
  return apiClient.post(`${path(shopId, shopOrderId)}/shipping-quote`, toParcelRequest(form));
}

export function requestShipping(shopId, shopOrderId, form) {
  return apiClient.post(`${path(shopId, shopOrderId)}/shipping-request`, toParcelRequest(form));
}

export function getShippingState(shopId, shopOrderId) {
  return apiClient.get(`${path(shopId, shopOrderId)}/shipping-state`);
}

export function reportShippingDispute(shopId, shopOrderId, reason) {
  return apiClient.post(`${path(shopId, shopOrderId)}/shipping-dispute`, { reason: reason.trim() });
}

export function getShopDisputes(shopId, { limit = MAX_PAGE, offset = 0 } = {}) {
  const query = new URLSearchParams({ limit: String(Math.min(limit, MAX_PAGE)), offset: String(offset) });
  return apiClient.get(`/shops/${enc(shopId)}/shipping-disputes?${query}`);
}
