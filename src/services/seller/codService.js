import { apiClient } from '../apiClient';
import { enc, fetchAllSlices, MAX_PAGE } from './constants';

// =====================================================================
// THU HỘ COD & ĐỐI SOÁT — API thật
//   GET  /shops/{shopId}/cod-payments?status=&limit=&offset=  -> SliceResponse<CodCollectionSummaryResponse>
//   GET  /shops/{shopId}/cod-payments/{id}                    -> CodCollectionResponse (có events)
//   GET  /shops/{shopId}/settlement-releases?limit=&offset= -> SliceResponse<ReleaseResponse>
// Shop CHỈ XEM. Đã thu do hãng/vận hành ghi nhận, đối soát do bộ phận tài chính, giải ngân do hệ thống (1 lần).
// Luồng: AWAITING_COLLECTION -> COLLECTED -> RECONCILED ; thu lỗi: AWAITING_COLLECTION -> COLLECTION_FAILED -> COLLECTED
// Giải ngân (kể cả vận đơn sandbox MOCK/GHN_STAGING/MANUAL) cộng doanh thu trừ phí sàn vào số dư (ledgerMode = LEDGER).
// =====================================================================

export const COD_STATUSES = ['AWAITING_COLLECTION', 'COLLECTION_FAILED', 'COLLECTED', 'RECONCILED', 'CANCELLED'];

const base = (shopId) => `/shops/${enc(shopId)}/cod-payments`;

export function getCodCollections(shopId, { status = '', limit = MAX_PAGE, offset = 0 } = {}) {
  const query = new URLSearchParams({ limit: String(Math.min(limit, MAX_PAGE)), offset: String(offset) });
  if (status) query.set('status', status);
  return apiClient.get(`${base(shopId)}?${query}`);
}

export function getAllCodCollections(shopId, { status = '' } = {}) {
  return fetchAllSlices(({ limit, offset }) => getCodCollections(shopId, { status, limit, offset }));
}

export function getCodCollection(shopId, collectionId) {
  return apiClient.get(`${base(shopId)}/${enc(collectionId)}`);
}

export function getSettlementReleases(shopId, { limit = MAX_PAGE, offset = 0 } = {}) {
  const query = new URLSearchParams({ limit: String(Math.min(limit, MAX_PAGE)), offset: String(offset) });
  return apiClient.get(`/shops/${enc(shopId)}/settlement-releases?${query}`);
}

export function getAllSettlementReleases(shopId) {
  return fetchAllSlices(({ limit, offset }) => getSettlementReleases(shopId, { limit, offset }));
}
