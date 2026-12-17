import { apiClient } from './apiClient';

// =====================================================================
// TÀI KHOẢN NGÂN HÀNG NHẬN TIỀN — API thật
//   GET  /banks                                              -> [{ code, name }] ngân hàng hỗ trợ
//   GET|PUT /users/me/bank-account                           người mua: nhận hoàn tiền đơn COD
//   GET|PUT /shops/{shopId}/finance/bank-account             shop: nhận tiền rút doanh thu
//   GET  /shops/{shopId}/returns/{returnId}/refund-account   shop xem tài khoản người mua để chuyển hoàn tiền
//   PUT body: { bankCode, accountNumber, accountHolder } -> BankAccountResponse
//   status: PENDING (chờ sàn xác minh) | VERIFIED | REJECTED (reviewNote = lý do). Sửa thông tin -> PENDING lại.
// Chưa có tài khoản -> 404 BANK_ACCOUNT_NOT_FOUND (các hàm get* trả về null).
// =====================================================================

const enc = encodeURIComponent;
const orNull = (promise) => promise.catch((error) => {
  if (error?.status === 404) return null;
  throw error;
});

let banksPromise = null;
/** Danh sách ngân hàng (gọi 1 lần, dùng lại). */
export function getBanks() {
  banksPromise ??= apiClient.get('/banks').catch((error) => {
    banksPromise = null;
    throw error;
  });
  return banksPromise;
}

const body = ({ bankCode, accountNumber, accountHolder }) => ({
  bankCode,
  accountNumber: String(accountNumber ?? '').replace(/[\s.-]/g, ''),
  accountHolder: toHolderName(accountHolder),
});

export const getMyBankAccount = () => orNull(apiClient.get('/users/me/bank-account'));
export const saveMyBankAccount = (value) => apiClient.put('/users/me/bank-account', body(value));

export const getShopBankAccount = (shopId) => orNull(apiClient.get(`/shops/${enc(shopId)}/finance/bank-account`));
export const saveShopBankAccount = (shopId, value) => apiClient.put(`/shops/${enc(shopId)}/finance/bank-account`, body(value));

export const getReturnRefundAccount = (shopId, returnId) =>
  orNull(apiClient.get(`/shops/${enc(shopId)}/returns/${enc(returnId)}/refund-account`));

/** "Nguyễn Văn  Đức" -> "NGUYEN VAN DUC" (cách ngân hàng in tên chủ tài khoản; Backend chuẩn hoá giống vậy). */
export function toHolderName(value) {
  return String(value ?? '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Kiểm tra nhanh phía giao diện (Backend kiểm tra lại). Trả về mã lỗi hoặc ''. */
export function validateBankAccount({ bankCode, accountNumber, accountHolder }) {
  if (!bankCode) return 'BANK_CODE_INVALID';
  if (!/^[0-9]{6,19}$/.test(String(accountNumber ?? '').replace(/[\s.-]/g, ''))) return 'BANK_ACCOUNT_NUMBER_INVALID';
  const holder = toHolderName(accountHolder);
  if (holder.length < 2 || !/^[A-Z]+( [A-Z]+)*$/.test(holder)) return 'BANK_ACCOUNT_HOLDER_INVALID';
  return '';
}

/** Số tài khoản che bớt: ••••6789 */
export const maskAccount = (number) => (number ? `••••${String(number).slice(-4)}` : '');
