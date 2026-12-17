import { apiClient } from '../apiClient';
import { enc } from './constants';

// =====================================================================
// SHOP CỦA TÔI — API thật
//   GET    /shops/mine?limit=&offset=     -> SliceResponse<ShopSummaryResponse>
//   GET    /shops/{shopId}                -> ShopResponse
//   PATCH  /shops/{shopId}                UpdateRequest -> ShopResponse
//   DELETE /shops/{shopId}                -> 204 (chỉ chủ shop, đóng shop)
//   GET    /shops/{shopId}/settings       -> SettingsResponse
//   PUT    /shops/{shopId}/settings       UpdateSettingsRequest -> SettingsResponse
// /shops/mine trả sẵn myRoles + myPermissions theo quyền hiệu lực của thành viên hiện tại.
// =====================================================================

export async function getMyShops({ limit = 50, offset = 0 } = {}) {
  return apiClient.get(`/shops/mine?limit=${limit}&offset=${offset}`);
}

export function getShop(shopId) {
  return apiClient.get(`/shops/${enc(shopId)}`);
}

export function uploadShopImage(shopId, kind, file) {
  const body = new FormData();
  body.append('file', file);
  return apiClient.post(`/shops/${enc(shopId)}/images/${enc(kind)}`, body);
}

// Chỉ gửi các trường có giá trị (PATCH)
export function updateShop(shopId, request) {
  const body = Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined));
  return apiClient.patch(`/shops/${enc(shopId)}`, body);
}

export function deleteShop(shopId) {
  return apiClient.delete(`/shops/${enc(shopId)}`);
}

export function getSettings(shopId) {
  return apiClient.get(`/shops/${enc(shopId)}/settings`);
}

export function updateSettings(shopId, request) {
  return apiClient.put(`/shops/${enc(shopId)}/settings`, {
    handlingDays: Number(request.handlingDays),
    returnWindowDays: Number(request.returnWindowDays),
    defaultShippingFeeMinor: Number(request.defaultShippingFeeMinor),
    allowCod: Boolean(request.allowCod),
    autoAcceptOrders: Boolean(request.autoAcceptOrders),
  });
}

// Hãng vận chuyển dùng khi giao hàng. Backend chưa có API đọc danh sách hãng của shop sau khi đăng ký.
export async function getShopShippingProviders(shopId) {
  const providers = await apiClient.get(`/shops/${enc(shopId)}/shipping-providers`);
  return providers.filter((provider) => provider.enabled && provider.available);
}
