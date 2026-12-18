import { apiClient } from './apiClient';
const path = id => `/payments/${encodeURIComponent(id)}/vietqr`;
export const getVietQr = (id, signal) => apiClient.get(path(id), { signal });
export const getVietQrStatus = (id, signal) => apiClient.get(`${path(id)}/status`, { signal });
export function paymentSecondsLeft(expiresAt, serverOffset = 0, now = Date.now()) {
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) ? Math.max(0, Math.ceil((expiry - now - serverOffset) / 1000)) : 0;
}
export const isTerminalQr = view => view?.orderStatus === 'CANCELLED' || ['PAID', 'EXPIRED', 'CANCELLED', 'FAILED'].includes(view?.status);
