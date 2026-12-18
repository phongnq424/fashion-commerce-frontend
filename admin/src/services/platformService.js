import { apiClient } from '@shared/services/apiClient';

// =====================================================================
// QUẢN TRỊ SÀN (nhân viên TrendyLab: PLATFORM_ADMIN / PLATFORM_MODERATOR / PLATFORM_SUPPORT) — API thật
// Mỗi API cần quyền cấp sàn riêng; không đủ quyền -> 403 (màn hình báo "không có quyền").
//   Duyệt người bán   GET  /admin/seller-onboardings/reviews?status=   | GET /admin/seller-onboardings/{id}
//                     POST /admin/seller-onboardings/{id}/decision     { decision: APPROVED|REJECTED, note }
//   Shop              GET  /admin/shops?status=  | GET /admin/shops/{id} | POST /admin/shops/{id}/moderation { action, reason }
//                     (getShopDirectory: tra tên shop theo shopId cho báo cáo vi phạm / đơn hàng)
//   Sản phẩm bị báo cáo GET /admin/product-moderation/cases?status= | GET .../cases/{id}
//                     POST /admin/product-moderation/products/{productId}/decision { caseId?, action, reason }
//   Người dùng        GET  /admin/users?query=&status=&role= | GET /admin/users/{id}
//                     POST /admin/users/{id}/suspend|activate { reason, expectedVersion }
//                     PUT|DELETE /admin/users/{id}/roles/{roleId}
//   Vai trò           GET /admin/roles | GET /admin/permissions | POST /admin/roles/{id}/activate|deactivate { reason, expectedVersion }
//   Đơn hàng (hỗ trợ) GET  /admin/orders?query=&status= | GET /admin/orders/{id}
//   Đánh giá          GET  /admin/reviews?status=&query= | POST /admin/reviews/{id}/hide|restore { reason }
//   Rút tiền          GET  /admin/finance/payouts?status=
//                     POST /admin/finance/payouts/{id}/approve|reject { expectedVersion, note }
//                     POST /admin/finance/payouts/{id}/paid { expectedVersion, paymentReference, note? }
//                     GET|PUT /admin/finance/shops/{shopId}/settings
//   Vận chuyển (platform.shipping.operate — PLATFORM_OPERATIONS)
//                     GET  /admin/shipping/shipments?status=&mode=&q= | GET /admin/shipping/shipments/{id}
//                     POST /admin/shipping/shipments/{id}/simulate { providerStatus, externalEventId?, location?, description? } (chỉ MOCK/MANUAL)
//                     POST /admin/shipping/shipments/{id}/sync     (đọc trạng thái GHN Staging)
//                     GET  /admin/shipping/disputes?status=        | POST /admin/shipping/disputes/{id}/resolve { resolutionNote }
//   Thu hộ COD        GET  /admin/cod-collections?shopId=&status= | GET /admin/cod-collections/{id}
//                     POST .../{id}/collect|fail   (platform.cod.collect — vận hành)
//                     POST .../{id}/reconcile      (platform.cod.reconcile — tài chính; không ghi sổ)
//   Giải ngân         GET  /admin/settlements/releases?shopId= | POST /admin/settlements/run (hệ thống tự chạy định kỳ)
// =====================================================================

export const ADMIN_ROLES = ['PLATFORM_ADMIN', 'PLATFORM_MODERATOR', 'PLATFORM_SUPPORT', 'PLATFORM_OPERATIONS', 'PLATFORM_FINANCE_OPERATOR'];
export const isPlatformStaff = (user) => (user?.roles ?? []).some((role) => ADMIN_ROLES.includes(role));

export const PAGE = 20;
export const getVietQrCases = ({ status = 'OPEN', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/payments/vietqr/cases?${new URLSearchParams({ status, limit, offset })}`);
export const getVietQrRefundAccount = id => apiClient.get(`/admin/payments/vietqr/cases/${encodeURIComponent(id)}/refund-account`);
export const resolveVietQrCase = (id, note, refundReference) =>
  apiClient.post(`/admin/payments/vietqr/cases/${encodeURIComponent(id)}/resolve`, { note: note.trim(), refundReference: refundReference?.trim() || null });
const enc = encodeURIComponent;
const qs = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  return query.toString();
};

// ----- Duyệt hồ sơ người bán -----
export const ONBOARDING_REVIEW_STATUSES = ['PENDING_REVIEW', 'REJECTED', 'COMPLETED'];
export const getOnboardingQueue = ({ status = 'PENDING_REVIEW', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/seller-onboardings/reviews?${qs({ status, limit, offset })}`);
export const getOnboarding = (id) => apiClient.get(`/admin/seller-onboardings/${enc(id)}`);
export const getOnboardingDocumentUrl = (id, kind) =>
  apiClient.get(`/admin/seller-onboardings/${enc(id)}/documents/${enc(kind)}/url`);
export const decideOnboarding = (id, { decision, note }) =>
  apiClient.post(`/admin/seller-onboardings/${enc(id)}/decision`, { decision, note: note?.trim() || null });

// ----- Shop -----
export const SHOP_STATUSES = ['DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED'];
export const SHOP_ACTIONS = ['SUSPEND', 'REACTIVATE', 'CLOSE'];
export const getShops = ({ status = '', limit = PAGE, offset = 0 } = {}) => apiClient.get(`/admin/shops?${qs({ status, limit, offset })}`);
export const getShop = (shopId) => apiClient.get(`/admin/shops/${enc(shopId)}`);
export const moderateShop = (shopId, { action, reason }) =>
  apiClient.post(`/admin/shops/${enc(shopId)}/moderation`, { action, reason: reason.trim() });
// Tổng quan doanh thu 1 shop (quyền platform.finance.manage): số dư, 30 ngày gần nhất, từ trước đến nay, đơn theo trạng thái
export const getShopFinanceOverview = (shopId) => apiClient.get(`/admin/finance/shops/${enc(shopId)}/overview`);
export const getShopFinanceSettings = (shopId) =>
  apiClient.get(`/admin/finance/shops/${enc(shopId)}/settings`);
export const updateShopFinanceSettings = (shopId, { platformFeeRateBp, minimumPayoutMinor, expectedVersion }) =>
  apiClient.put(`/admin/finance/shops/${enc(shopId)}/settings`, {
    platformFeeRateBp: Number(platformFeeRateBp),
    minimumPayoutMinor: Number(minimumPayoutMinor),
    expectedVersion,
  });

// ----- Kiểm duyệt sản phẩm (báo cáo vi phạm) -----
export const CASE_STATUSES = ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'];
export const PRODUCT_ACTIONS = ['WARN', 'HIDE', 'REMOVE', 'RESTORE', 'DISMISS'];
export const getModerationCases = ({ status = 'OPEN', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/product-moderation/cases?${qs({ status, limit, offset })}`);
export const getModerationCase = (caseId) => apiClient.get(`/admin/product-moderation/cases/${enc(caseId)}`);
export const moderateProduct = (productId, { caseId, action, reason }) =>
  apiClient.post(`/admin/product-moderation/products/${enc(productId)}/decision`, { caseId: caseId ?? null, action, reason: reason.trim() });

// ----- Người dùng & vai trò -----
export const USER_STATUSES = ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'];
export const getUsers = ({ query = '', status = '', role = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/users?${qs({ query, status, role, limit, offset })}`);
export const getUser = (userId) => apiClient.get(`/admin/users/${enc(userId)}`);
export const setUserActive = (user, active, reason) =>
  apiClient.post(`/admin/users/${enc(user.id)}/${active ? 'activate' : 'suspend'}`, { reason: reason.trim(), expectedVersion: user.version });
export const assignRole = (userId, roleId) => apiClient.put(`/admin/users/${enc(userId)}/roles/${enc(roleId)}`);
export const removeRole = (userId, roleId) => apiClient.delete(`/admin/users/${enc(userId)}/roles/${enc(roleId)}`);
export const getRoles = () => apiClient.get('/admin/roles');
export const getPermissions = () => apiClient.get('/admin/permissions');
export const setRoleActive = (role, active, reason) =>
  apiClient.post(`/admin/roles/${enc(role.id)}/${active ? 'activate' : 'deactivate'}`, { reason: reason.trim(), expectedVersion: role.version });

// ----- Đơn hàng (hỗ trợ khách) -----
export const ORDER_STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'PARTIALLY_SHIPPED', 'SHIPPED', 'COMPLETED', 'CANCELLED', 'PARTIALLY_CANCELLED'];
export const getOrders = ({ query = '', status = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/orders?${qs({ query, status, limit, offset })}`);
export const getOrder = (orderId) => apiClient.get(`/admin/orders/${enc(orderId)}`);

// ----- Đánh giá -----
export const REVIEW_STATUSES = ['PUBLISHED', 'HIDDEN'];
export const getReviews = ({ status = '', query = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/reviews?${qs({ status, query, limit, offset })}`);
export const setReviewHidden = (reviewId, hidden, reason) =>
  apiClient.post(`/admin/reviews/${enc(reviewId)}/${hidden ? 'hide' : 'restore'}`, { reason: reason.trim() });

// ----- Rút tiền của shop -----
export const PAYOUT_STATUSES = ['REQUESTED', 'APPROVED', 'REJECTED', 'PAID', 'CANCELLED'];
export const getPayouts = ({ status = '', limit = PAGE, offset = 0 } = {}) => apiClient.get(`/admin/finance/payouts?${qs({ status, limit, offset })}`);
export const approvePayout = (payout, note) =>
  apiClient.post(`/admin/finance/payouts/${enc(payout.id)}/approve`, { expectedVersion: payout.version, note: note.trim() });
export const rejectPayout = (payout, note) =>
  apiClient.post(`/admin/finance/payouts/${enc(payout.id)}/reject`, { expectedVersion: payout.version, note: note.trim() });
export const markPayoutPaid = (payout, { paymentReference, note }) =>
  apiClient.post(`/admin/finance/payouts/${enc(payout.id)}/paid`, {
    expectedVersion: payout.version,
    paymentReference: paymentReference.trim(),
    note: note?.trim() || null,
  });

// ----- Tài khoản ngân hàng nhận tiền (shop rút doanh thu, người mua nhận hoàn tiền COD) -----
//   GET  /admin/finance/bank-accounts?status=          PENDING | VERIFIED | REJECTED
//   POST /admin/finance/bank-accounts/{id}/verify|reject { expectedVersion, note }   (từ chối bắt buộc có lý do)
export const BANK_ACCOUNT_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'];
export const getBankAccounts = ({ status = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/finance/bank-accounts?${qs({ status, limit, offset })}`);
export const verifyBankAccount = (account, note) =>
  apiClient.post(`/admin/finance/bank-accounts/${enc(account.id)}/verify`, { expectedVersion: account.version, note: note?.trim() || null });
export const rejectBankAccount = (account, note) =>
  apiClient.post(`/admin/finance/bank-accounts/${enc(account.id)}/reject`, { expectedVersion: account.version, note: note.trim() });

// ----- Gom nhiều trang (BE giới hạn limit ≤ 100, không trả tổng số) -----
// Dùng cho dashboard / tra cứu: tải lần lượt tới khi hết hoặc chạm maxPages.
// ----- Vận chuyển (vận hành nền tảng) -----
export const SHIPMENT_STATUSES = ['REQUESTED', 'CREATED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNING', 'RETURNED', 'CANCELLED', 'EXCEPTION'];
export const SHIPPING_MODES = ['MOCK', 'GHN_STAGING', 'MANUAL'];
// Sự kiện mô phỏng được (mã GHN gốc hoặc tên đã chuẩn hoá đều hợp lệ ở Backend)
export const SIMULATABLE_EVENTS = ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNING', 'RETURNED', 'CANCELLED', 'EXCEPTION'];
export const DISPUTE_STATUSES = ['OPEN', 'RESOLVED'];
export const getShipments = ({ status = '', mode = '', query = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/shipping/shipments?${qs({ status, mode, q: query, limit, offset })}`);
export const getShipment = (id) => apiClient.get(`/admin/shipping/shipments/${enc(id)}`);
export const simulateShipmentEvent = (id, { providerStatus, externalEventId, location, description }) =>
  apiClient.post(`/admin/shipping/shipments/${enc(id)}/simulate`, {
    providerStatus,
    externalEventId: externalEventId?.trim() || null,
    location: location?.trim() || null,
    description: description?.trim() || null,
  });
export const syncShipment = (id) => apiClient.post(`/admin/shipping/shipments/${enc(id)}/sync`);
// Backend trả mảng -> bọc thành SliceResponse cho useAdminList
export const getShippingDisputes = ({ status = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/shipping/disputes?${qs({ status, limit, offset })}`).then((items) => ({ items, hasMore: items.length === limit }));
export const resolveShippingDispute = (id, resolutionNote) =>
  apiClient.post(`/admin/shipping/disputes/${enc(id)}/resolve`, { resolutionNote: resolutionNote.trim() });

// ----- Thu hộ COD: vận hành ghi nhận thu, tài chính đối soát -----
export const COD_STATUSES = ['AWAITING_COLLECTION', 'COLLECTION_FAILED', 'COLLECTED', 'RECONCILED', 'CANCELLED'];
export const getCodCollections = ({ status = '', shopId = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/cod-collections?${qs({ status, shopId, limit, offset })}`);
export const getCodCollection = (id) => apiClient.get(`/admin/cod-collections/${enc(id)}`);
export const confirmCodCollected = (id, { amountCollectedMinor, collectionReference, note }) =>
  apiClient.post(`/admin/cod-collections/${enc(id)}/collect`, {
    amountCollectedMinor: Number(amountCollectedMinor),
    collectionReference: collectionReference.trim(),
    note: note?.trim() || null,
  });
export const failCodCollection = (id, reason) => apiClient.post(`/admin/cod-collections/${enc(id)}/fail`, { reason: reason.trim() });
export const reconcileCodCollection = (id, { reconciliationReference, note }) =>
  apiClient.post(`/admin/cod-collections/${enc(id)}/reconcile`, {
    reconciliationReference: reconciliationReference.trim(),
    note: note?.trim() || null,
  });

// ----- Giải ngân cho shop (hệ thống thực hiện, 1 lần / đơn) -----
export const getSettlementReleases = ({ shopId = '', limit = PAGE, offset = 0 } = {}) =>
  apiClient.get(`/admin/settlements/releases?${qs({ shopId, limit, offset })}`);
export const runSettlementNow = () => apiClient.post('/admin/settlements/run');

export async function getAllPages(fetchPage, params = {}, maxPages = 20) {
  const items = [];
  for (let page = 0; page < maxPages; page += 1) {
    const slice = await fetchPage({ ...params, limit: 100, offset: page * 100 });
    items.push(...(slice?.items ?? []));
    if (!slice?.hasMore) return { items, truncated: false };
  }
  return { items, truncated: true };
}

// ----- Danh bạ shop: shopId -> { name, slug, logoUrl, status } -----
// Báo cáo vi phạm (ModerationCase) và đơn con (ShopOrderResponse) chỉ có shopId, không có tên shop,
// nên FE tải danh sách shop 1 lần (GET /admin/shops) rồi tra theo id. Lưu tạm 60 giây.
let shopDirectory = null;
let shopDirectoryAt = 0;
export function getShopDirectory({ fresh = false } = {}) {
  if (fresh || !shopDirectory || Date.now() - shopDirectoryAt > 60000) {
    shopDirectoryAt = Date.now();
    shopDirectory = getAllPages(getShops, {}, 10)
      .then(({ items }) => new Map(items.map((shop) => [shop.id, shop])))
      .catch((error) => {
        shopDirectory = null;
        throw error;
      });
  }
  return shopDirectory;
}
