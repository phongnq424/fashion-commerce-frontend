// =====================================================================
// VẬN CHUYỂN / COD / GIẢI NGÂN cho BE giả — mô phỏng đúng contract Backend thật (V29):
//   - Shop chỉ tạo yêu cầu vận chuyển, xem trạng thái, báo sai lệch.
//   - Trạng thái giao hàng chỉ đổi qua "sự kiện của hãng" (inbox chống trùng theo nguồn + khoá sự kiện).
//   - Giao thành công -> COD "đã thu" do hệ thống ghi nhận; tài chính đối soát (không ghi sổ).
//   - Giải ngân 1 lần/đơn khi đủ điều kiện; MOCK/GHN_STAGING chỉ là bản ghi mô phỏng, không cộng số dư.
// BE giả không có token GHN nên GHN_STAGING luôn "chưa cấu hình".
// =====================================================================
import { releaseStock, settleShopOrder, syncOrderStatus } from './logic.js';
import { fail, now, pushNotification, uuid } from './util.js';

export const SHIPPING_MODES = [
  { mode: 'MOCK', available: true, sandbox: true, description: 'Phí giao hàng mô phỏng theo kiện; không phát sinh giao dịch vận chuyển thật.' },
  { mode: 'GHN_STAGING', available: false, sandbox: true, description: 'GHN môi trường Staging: dữ liệu giả lập, không phát sinh đơn thật.' },
  { mode: 'MANUAL', available: true, sandbox: true, description: 'Hãng ngoài hệ thống; chỉ vận hành nền tảng ghi nhận trạng thái.' },
];

const RANK = { REQUESTED: 0, CREATED: 1, PICKED_UP: 2, IN_TRANSIT: 3, OUT_FOR_DELIVERY: 4, DELIVERED: 5 };
const HANDED_OVER = ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'EXCEPTION'];
export const SHIPMENT_STATUSES = ['REQUESTED', 'CREATED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNING', 'RETURNED', 'CANCELLED', 'EXCEPTION'];

// Giống ShippingStatus.canTransition của Backend: chỉ cho tiến tới hợp lệ.
export function canTransition(current, next) {
  if (!SHIPMENT_STATUSES.includes(next) || current === next) return false;
  if (['DELIVERED', 'RETURNED', 'CANCELLED'].includes(current)) return false;
  switch (next) {
    case 'CANCELLED': return ['REQUESTED', 'CREATED'].includes(current);
    case 'EXCEPTION': return current !== 'REQUESTED';
    case 'RETURNING': return HANDED_OVER.includes(current);
    case 'RETURNED': return HANDED_OVER.includes(current) || current === 'RETURNING' || current === 'CREATED';
    case 'DELIVERED': return current !== 'RETURNING';
    case 'DELIVERY_FAILED': return ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(current);
    default:
      return ['DELIVERY_FAILED', 'EXCEPTION'].includes(current) || (RANK[next] ?? -1) > (RANK[current] ?? 99);
  }
}

export { mockFee } from './parcelPricing.js';

const list = (db, key) => (db[key] ??= []);

// Vận đơn cũ trong dữ liệu mẫu (trước khi có yêu cầu vận chuyển) coi như hãng ngoài đã xác nhận.
export function shipmentState(so) {
  const s = so.shipment;
  return {
    shipmentId: s.id, shopOrderId: so.id, status: s.status, providerMode: s.providerMode ?? 'MANUAL',
    requestState: s.requestState ?? 'CONFIRMED', trackingNumber: s.trackingNumber, lastProviderStatus: s.lastProviderStatus ?? null,
    lastProviderError: s.lastProviderError ?? null, bookingAttempt: s.bookingAttempt ?? 1, providerFeeMinor: s.providerFeeMinor ?? null,
    sandbox: true, parcel: s.parcel ?? null,
  };
}

export const disputeView = (db, d) => {
  const so = db.shopOrders.find((x) => x.id === d.shopOrderId);
  return { ...d, shopOrderNumber: so?.shopOrderNumber ?? null };
};

export function moveCod(c, toStatus, actorUserId, extra = {}) {
  c.events.push({ id: uuid(), fromStatus: c.status, toStatus, actorUserId, amountMinor: extra.amountMinor ?? null, reference: extra.reference ?? null, reason: extra.reason ?? null, occurredAt: now(), createdAt: now() });
  c.status = toStatus;
  c.version += 1;
  c.updatedAt = now();
}

function syncPayment(db, so) {
  const order = db.orders.find((o) => o.id === so.orderId);
  const cods = db.cod.filter((c) => c.orderId === order.id && c.status !== 'CANCELLED');
  if (cods.length && cods.every((c) => ['COLLECTED', 'RECONCILED'].includes(c.status))) {
    order.payment.status = 'PAID';
    order.payment.paidAt = order.payment.paidAt ?? now();
    order.paidAt = order.paidAt ?? now();
  }
}

/** COD do hãng/vận hành ghi nhận đã thu (actor null = hệ thống, theo sự kiện giao hàng của hãng). */
export function collectCod(db, c, actorUserId, reference) {
  moveCod(c, 'COLLECTED', actorUserId, { amountMinor: c.expectedAmountMinor, reference });
  Object.assign(c, { collectedAmountMinor: c.expectedAmountMinor, collectionReference: reference, collectedAt: now(), collectedBy: actorUserId, paymentStatus: 'PAID' });
  syncPayment(db, db.shopOrders.find((x) => x.id === c.shopOrderId));
}

// Hãng mô phỏng không có tiền thật -> hệ thống ghi luôn "tiền đã về sàn" (giống backend V39).
export const SIMULATED_MODES = ['MOCK', 'GHN_STAGING'];
export function remitSimulatedCod(c, reference) {
  const ref = `SIMULATED-REMITTANCE:${reference}`;
  moveCod(c, 'RECONCILED', null, { amountMinor: c.collectedAmountMinor, reference: ref });
  Object.assign(c, { reconciledAt: now(), reconciledBy: null, reconciliationReference: ref, reconciliationNote: 'Simulated carrier remittance' });
}

const touch = (db, so, status) => {
  if (status) so.status = status;
  so.updatedAt = now();
  syncOrderStatus(db, db.orders.find((o) => o.id === so.orderId));
};

/**
 * Áp dụng 1 sự kiện của hãng (mô phỏng / webhook / polling). Trả 'APPLIED' | 'IGNORED' | 'DUPLICATE'.
 * Chống trùng theo (source, externalKey) giống bảng shipping_event_inbox.
 */
export function applyCarrierEvent(db, so, { source, externalKey, providerStatus, location = null, description = null }) {
  const s = so.shipment;
  if (!s || (s.requestState ?? 'CONFIRMED') !== 'CONFIRMED') fail(409, 'SHIPMENT_NOT_CONFIRMED', 'Shipment booking is not confirmed');
  const inbox = list(db, 'shippingInbox');
  if (inbox.some((i) => i.source === source && i.externalKey === externalKey)) return 'DUPLICATE';
  const next = String(providerStatus ?? '').trim().toUpperCase();
  const row = { id: uuid(), shipmentId: s.id, source, externalKey, providerStatus, outcome: null, occurredAt: now(), receivedAt: now(), processedAt: now() };
  inbox.unshift(row);
  if (!canTransition(s.status, next)) {
    row.outcome = 'IGNORED';
    return 'IGNORED';
  }
  const at = now();
  s.events.push({ id: uuid(), status: next, location, description, occurredAt: at, createdAt: at });
  Object.assign(s, { status: next, lastProviderStatus: providerStatus, updatedAt: at });
  row.outcome = 'APPLIED';

  if (HANDED_OVER.includes(next) && so.status === 'READY_TO_SHIP') {
    s.shippedAt = s.shippedAt ?? at;
    touch(db, so, 'SHIPPED');
    pushNotification(db, so.buyerId, 'ORDER_SHIPPED', 'Đơn đang được giao', `Đơn ${so.shopOrderNumber} đã được bàn giao cho đơn vị vận chuyển.`, { orderId: so.orderId, shopOrderId: so.id });
  }
  const cod = db.cod.find((c) => c.shopOrderId === so.id);
  if (next === 'DELIVERED') {
    s.deliveredAt = at;
    if (so.status === 'READY_TO_SHIP') s.shippedAt = s.shippedAt ?? at;
    if (['READY_TO_SHIP', 'SHIPPED'].includes(so.status)) touch(db, so, 'DELIVERED');
    if (cod && ['AWAITING_COLLECTION', 'COLLECTION_FAILED'].includes(cod.status)) {
      const reference = `${s.providerMode ?? 'MANUAL'}:${s.trackingNumber ?? s.id}`;
      collectCod(db, cod, null, reference);
      if (SIMULATED_MODES.includes(s.providerMode)) remitSimulatedCod(cod, reference);
    }
    pushNotification(db, so.buyerId, 'ORDER_DELIVERED', 'Đơn đã được giao', `Đơn ${so.shopOrderNumber} đã giao. Hãy bấm "Đã nhận được hàng" nếu mọi thứ ổn.`, { orderId: so.orderId, shopOrderId: so.id });
  } else if (next === 'RETURNED') {
    if (cod && cod.status === 'AWAITING_COLLECTION') {
      moveCod(cod, 'COLLECTION_FAILED', null, { reason: 'Hàng hoàn về shop' });
      Object.assign(cod, { failureReason: 'Hàng hoàn về shop', paymentStatus: 'FAILED' });
    }
    releaseStock(db, so);
  } else {
    touch(db, so);
  }
  return 'APPLIED';
}

// ---------------------------------------------------------------- hoàn tất & giải ngân
const OPEN_RETURN = ['REQUESTED', 'APPROVED', 'RETURNING', 'RECEIVED'];
const hasOpenReturn = (db, so) => db.returns.some((r) => r.shopOrderId === so.id && OPEN_RETURN.includes(r.status));
const hasOpenDispute = (db, so) => list(db, 'shippingDisputes').some((d) => d.shopOrderId === so.id && d.status === 'OPEN');

// Thời hạn khiếu nại tính từ lúc hãng báo giao. MOCK_CLAIM_WINDOW_SECONDS rút ngắn hạn để demo (giống SETTLEMENT_CLAIM_WINDOW_OVERRIDE).
export function claimWindowMs(db, so) {
  const override = Number(globalThis.process?.env?.MOCK_CLAIM_WINDOW_SECONDS);
  if (override > 0) return override * 1000;
  const shop = db.shops.find((s) => s.id === so.shopId);
  return (shop?.settings?.returnWindowDays ?? 7) * 86400000;
}
export const claimWindowOpen = (db, so, at = Date.now()) =>
  !so.buyerReceivedConfirmedAt && Boolean(so.shipment?.deliveredAt) && at < Date.parse(so.shipment.deliveredAt) + claimWindowMs(db, so);

/** Đơn shop DELIVERED -> COMPLETED (người mua xác nhận hoặc hết hạn khiếu nại). Tiền COD không ghi sổ ở bước này. */
export function completeDelivered(db, so) {
  so.completedAt = now();
  releaseStock(db, so, { consume: true });
  touch(db, so, 'COMPLETED');
}

/** 1 lượt chạy của job giải ngân: hoàn tất đơn hết hạn khiếu nại rồi giải ngân đơn đủ điều kiện (1 lần/đơn). */
export function runSettlement(db) {
  let completedOrders = 0;
  let released = 0;
  for (const so of db.shopOrders) {
    if (so.status === 'DELIVERED' && !claimWindowOpen(db, so) && !hasOpenReturn(db, so)) {
      completeDelivered(db, so);
      completedOrders += 1;
    }
  }
  const releases = list(db, 'settlementReleases');
  for (const cod of db.cod) {
    const so = db.shopOrders.find((x) => x.id === cod.shopOrderId);
    if (!so || cod.status !== 'RECONCILED' || so.status !== 'COMPLETED' || so.shipment?.status !== 'DELIVERED') continue;
    if (claimWindowOpen(db, so) || hasOpenReturn(db, so) || hasOpenDispute(db, so)) continue;
    if (releases.some((r) => r.shopOrderId === so.id || r.codCollectionId === cod.id)) continue;
    const mode = so.shipment.providerMode ?? 'MANUAL';
    const refundedMinor = db.returns.filter((r) => r.shopOrderId === so.id && r.refund?.status === 'SUCCEEDED').reduce((s, r) => s + (r.refund.amountMinor ?? 0), 0);
    const shop = db.shops.find((s) => s.id === so.shopId);
    releases.unshift({
      id: uuid(), shopId: so.shopId, shopName: shop?.name ?? null, shopOrderId: so.id, shopOrderNumber: so.shopOrderNumber,
      codCollectionId: cod.id, providerMode: mode, ledgerMode: 'LEDGER',
      collectedMinor: cod.collectedAmountMinor ?? cod.expectedAmountMinor, refundedMinor,
      netMinor: (cod.collectedAmountMinor ?? cod.expectedAmountMinor) - refundedMinor,
      releaseReason: so.buyerReceivedConfirmedAt ? 'BUYER_CONFIRMED' : 'CLAIM_WINDOW_EXPIRED', releasedAt: now(),
    });
    // App demo chỉ giao qua sandbox, nên giải ngân sandbox cũng cộng doanh thu (trừ phí sàn) vào số dư như backend.
    if (shop) {
      settleShopOrder(db, so);
      pushNotification(db, shop.ownerUserId, 'SETTLEMENT_RELEASED', 'Đã giải ngân đơn hàng', `Doanh thu đơn ${so.shopOrderNumber} (sau phí sàn) đã được cộng vào số dư khả dụng.`, { shopId: so.shopId, shopOrderId: so.id });
    }
    released += 1;
  }
  return { completedOrders, released };
}
