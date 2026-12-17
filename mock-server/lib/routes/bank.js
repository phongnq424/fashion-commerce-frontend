// Tài khoản ngân hàng nhận tiền — giống BE thật (finance/bank):
//   GET /banks | GET|PUT /users/me/bank-account | GET|PUT /shops/{shopId}/finance/bank-account
//   GET /shops/{shopId}/returns/{returnId}/refund-account
//   GET /admin/finance/bank-accounts?status= | POST /admin/finance/bank-accounts/{id}/verify|reject
// BE giả không có hồ sơ CCCD đã duyệt nên không đối chiếu tên chủ tài khoản của shop (expectedHolderNames rỗng).
import { requireAdmin, requireShop, requireUser } from '../guard.js';
import { bad, byNewest, clone, conflict, fail, notFound, now, pushNotification, slice, uuid } from '../util.js';

export const BANKS = [
  ['VCB', 'Vietcombank'], ['BIDV', 'BIDV'], ['ICB', 'VietinBank'], ['VBA', 'Agribank'], ['MB', 'MB Bank'],
  ['TCB', 'Techcombank'], ['ACB', 'ACB'], ['VPB', 'VPBank'], ['TPB', 'TPBank'], ['STB', 'Sacombank'],
  ['HDB', 'HDBank'], ['VIB', 'VIB'], ['SHB', 'SHB'], ['EIB', 'Eximbank'], ['MSB', 'MSB'], ['OCB', 'OCB'],
  ['SEAB', 'SeABank'], ['LPB', 'LPBank'], ['NAB', 'Nam A Bank'], ['CAKE', 'CAKE by VPBank'], ['TIMO', 'Timo by BVBank'],
].map(([code, name]) => ({ code, name }));
const bankName = (code) => BANKS.find((bank) => bank.code === code)?.name ?? null;

const accounts = (db) => (db.bankAccounts ??= []);

export function bankAccountView(db, row, admin = false) {
  if (!row) return null;
  const shop = row.shopId ? db.shops.find((s) => s.id === row.shopId) : null;
  const user = row.userId ? db.users.find((u) => u.id === row.userId) : null;
  return {
    ...clone(row),
    bankName: bankName(row.bankCode),
    ownerName: shop?.name ?? user?.displayName ?? null,
    expectedHolderNames: admin ? [] : null,
  };
}

export const shopBankAccount = (db, shopId) => accounts(db).find((a) => a.ownerType === 'SHOP' && a.shopId === shopId) ?? null;
export const userBankAccount = (db, userId) => accounts(db).find((a) => a.ownerType === 'USER' && a.userId === userId) ?? null;
export const bankSnapshot = (row) => ({ bankCode: row.bankCode, bankName: bankName(row.bankCode), accountNumber: row.accountNumber, accountHolder: row.accountHolder });

const holderKey = (value) => String(value ?? '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD')
  .replace(/\p{M}/gu, '').toUpperCase().replace(/\s+/g, ' ').trim();

function normalize(body) {
  const bankCode = String(body.bankCode ?? '').trim().toUpperCase();
  if (!bankName(bankCode)) bad('BANK_CODE_INVALID');
  const accountNumber = String(body.accountNumber ?? '').replace(/[\s.-]/g, '');
  if (!/^[0-9]{6,19}$/.test(accountNumber)) bad('BANK_ACCOUNT_NUMBER_INVALID');
  const accountHolder = holderKey(body.accountHolder);
  if (accountHolder.length < 2 || !/^[A-Z]+( [A-Z]+)*$/.test(accountHolder)) bad('BANK_ACCOUNT_HOLDER_INVALID');
  return { bankCode, accountNumber, accountHolder };
}

// Tạo / thay thông tin: mọi thay đổi -> PENDING; gửi lại đúng tài khoản chưa bị từ chối thì giữ nguyên
function save(db, owner, body, actorId) {
  const value = normalize(body);
  let row = owner.shopId ? shopBankAccount(db, owner.shopId) : userBankAccount(db, owner.userId);
  if (row && row.status !== 'REJECTED' && row.bankCode === value.bankCode && row.accountNumber === value.accountNumber
    && row.accountHolder === value.accountHolder) return row;
  const at = now();
  if (!row) {
    row = { id: uuid(), ownerType: owner.shopId ? 'SHOP' : 'USER', shopId: owner.shopId ?? null, userId: owner.userId ?? null, version: -1, createdAt: at };
    accounts(db).push(row);
  }
  Object.assign(row, value, { status: 'PENDING', reviewNote: null, reviewedAt: null, reviewedBy: null, updatedBy: actorId, version: row.version + 1, updatedAt: at });
  return row;
}

const FINANCE = ['PLATFORM_ADMIN', 'PLATFORM_FINANCE_OPERATOR'];

function decide(ctx, status) {
  const me = requireAdmin(ctx, FINANCE);
  const row = accounts(ctx.db).find((a) => a.id === ctx.params.id);
  if (!row) notFound('BANK_ACCOUNT_NOT_FOUND');
  if (Number(ctx.body.expectedVersion) !== row.version) conflict('VERSION_CONFLICT');
  if (row.status !== 'PENDING') conflict('BANK_ACCOUNT_NOT_PENDING');
  const note = ctx.body.note?.trim() || null;
  if (status === 'REJECTED' && !note) bad('BANK_ACCOUNT_REJECT_NOTE_REQUIRED');
  Object.assign(row, { status, reviewNote: note, reviewedAt: now(), reviewedBy: me.id, version: row.version + 1, updatedAt: now() });
  const recipient = row.shopId ? ctx.db.shops.find((s) => s.id === row.shopId)?.ownerUserId : row.userId;
  if (recipient) {
    pushNotification(ctx.db, recipient, `BANK_ACCOUNT_${status}`,
      status === 'VERIFIED' ? 'Tài khoản ngân hàng đã được xác minh' : 'Tài khoản ngân hàng bị từ chối',
      status === 'VERIFIED' ? 'Tài khoản đã sẵn sàng nhận tiền.' : `Lý do: ${note}.`, { status });
  }
  return bankAccountView(ctx.db, row, true);
}

export const bankRoutes = [
  ['GET', '/banks', (ctx) => {
    requireUser(ctx);
    return clone(BANKS);
  }],
  ['GET', '/users/me/bank-account', (ctx) => {
    const me = requireUser(ctx);
    return bankAccountView(ctx.db, userBankAccount(ctx.db, me.id)) ?? notFound('BANK_ACCOUNT_NOT_FOUND');
  }],
  ['PUT', '/users/me/bank-account', (ctx) => {
    const me = requireUser(ctx);
    return bankAccountView(ctx.db, save(ctx.db, { userId: me.id }, ctx.body, me.id));
  }],
  ['GET', '/shops/{shopId}/finance/bank-account', (ctx) => {
    const { shop } = requireShop(ctx, ctx.params.shopId, 'sales');
    return bankAccountView(ctx.db, shopBankAccount(ctx.db, shop.id)) ?? notFound('BANK_ACCOUNT_NOT_FOUND');
  }],
  ['PUT', '/shops/{shopId}/finance/bank-account', (ctx) => {
    const { shop, me } = requireShop(ctx, ctx.params.shopId, 'sales');
    return bankAccountView(ctx.db, save(ctx.db, { shopId: shop.id }, ctx.body, me.id));
  }],
  ['GET', '/shops/{shopId}/returns/{returnId}/refund-account', (ctx) => {
    const { shop } = requireShop(ctx, ctx.params.shopId, 'returns');
    const r = ctx.db.returns.find((x) => x.id === ctx.params.returnId && x.shopId === shop.id);
    if (!r) notFound('RETURN_NOT_FOUND');
    return bankAccountView(ctx.db, userBankAccount(ctx.db, r.buyerId)) ?? notFound('BANK_ACCOUNT_NOT_FOUND');
  }],
  ['GET', '/admin/finance/bank-accounts', (ctx) => {
    requireAdmin(ctx, FINANCE);
    const status = ctx.query.get('status');
    if (status && !['PENDING', 'VERIFIED', 'REJECTED'].includes(status)) bad('BANK_ACCOUNT_STATUS_INVALID');
    const rows = accounts(ctx.db).filter((a) => !status || a.status === status).sort(byNewest('updatedAt'));
    return slice(rows.map((row) => bankAccountView(ctx.db, row, true)), ctx.query);
  }],
  ['POST', '/admin/finance/bank-accounts/{id}/verify', (ctx) => decide(ctx, 'VERIFIED')],
  ['POST', '/admin/finance/bank-accounts/{id}/reject', (ctx) => decide(ctx, 'REJECTED')],
];

/** Dùng ở route rút tiền / hoàn tiền: tài khoản phải đã xác minh, nếu không -> 409 với mã của BE thật. */
export function requireVerified(row, code) {
  if (!row || row.status !== 'VERIFIED') fail(409, code, code);
  return bankSnapshot(row);
}
