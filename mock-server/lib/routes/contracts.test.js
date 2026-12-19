import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSeed } from '../seed.js';
import { authRoutes } from './auth.js';
import { buyerRoutes } from './buyer.js';
import { sellerRoutes } from './seller.js';
import { estimateShipping, mockFee } from '../parcelPricing.js';
import { buyerReceiptState, orderResponse, settleShopOrder } from '../logic.js';

const handler = (routes, method, path) => routes.find(([verb, route]) => method === verb && path === route)[2];

test('demo quick SKU table saves a whole batch or nothing, like the real backend', () => {
  const db = buildSeed();
  const product = db.products.find(row => row.variants.length >= 2);
  const shop = db.shops.find(row => row.id === product.shopId);
  const [first, second] = product.variants;
  const ctx = { db, me: db.users.find(user => user.id === shop.ownerUserId), params: { shopId: shop.id, productId: product.id }, query: new URLSearchParams() };
  const bulk = handler(sellerRoutes, 'PUT', '/shops/{shopId}/products/{productId}/variants/bulk');
  const stock = handler(sellerRoutes, 'PUT', '/shops/{shopId}/products/{productId}/inventory');
  const before = structuredClone(product.variants);

  ctx.body = { expectedVersion: product.version, items: [
    { variantId: first.id, price: { priceMinor: 120000, compareAtPriceMinor: null } },
    { variantId: second.id, price: { priceMinor: 200000, compareAtPriceMinor: 100000 } },
  ] };
  assert.throws(() => bulk(ctx), error => error.code === 'PRODUCT_COMPARE_PRICE_INVALID');
  assert.deepEqual(product.variants, before);

  ctx.body.items[1].price.compareAtPriceMinor = null;
  ctx.body.items[1].sellerSku = 'QUICK-EDIT-SKU';
  const response = bulk(ctx);
  assert.equal(response.variants.find(v => v.id === first.id).priceMinor, 120000);
  assert.equal(response.variants.find(v => v.id === second.id).sellerSku, 'QUICK-EDIT-SKU');

  ctx.body = { items: [{ variantId: first.id, quantityOnHand: 50, expectedQuantityOnHand: first.quantityOnHand + 1 }] };
  assert.throws(() => stock(ctx), error => error.code === 'INVENTORY_CHANGED');
  ctx.body = { items: [{ variantId: first.id, quantityOnHand: 50, expectedQuantityOnHand: first.quantityOnHand }] };
  assert.equal(stock(ctx).variants.find(v => v.id === first.id).quantityOnHand, 50);
});

test('editing size and colour choices preserves SKU ids, stock, packaging and existing order snapshots', () => {
  const db = buildSeed();
  const product = db.products[0];
  const shop = db.shops.find(row => row.id === product.shopId);
  product.options = product.options.filter(option => option.type !== 'COLOR');
  product.variants.forEach(variant => { delete variant.selections.COLOR; });
  const before = structuredClone(product.variants);
  const oldOrders = structuredClone(db.shopOrders);
  const ctx = { db, me: db.users.find(user => user.id === shop.ownerUserId), params: { shopId: shop.id, productId: product.id, optionType: 'COLOR' }, body: {}, query: new URLSearchParams() };
  const add = handler(sellerRoutes, 'POST', '/shops/{shopId}/products/{productId}/options/{optionType}/values');
  const rename = handler(sellerRoutes, 'PATCH', '/shops/{shopId}/products/{productId}/options/{optionType}/values/{valueId}');
  const remove = handler(sellerRoutes, 'DELETE', '/shops/{shopId}/products/{productId}/options/{optionType}/values/{valueId}');
  ctx.body = { expectedVersion: product.version, label: 'Đen', code: 'DEN', hexColor: '#1b1b1b' };
  add(ctx);
  assert.deepEqual(product.variants, before.map(variant => ({ ...variant, selections: { ...variant.selections, COLOR: 'DEN' } })));
  const initialColor = product.options.find(option => option.type === 'COLOR').values[0];
  ctx.params.valueId = initialColor.id;
  ctx.body = { expectedVersion: product.version, label: 'Đen than', code: initialColor.code, hexColor: '#242424' };
  rename(ctx);
  assert.equal(initialColor.label, 'Đen than');
  assert.equal(product.variants[0].selections.COLOR, 'DEN');
  ctx.body = { expectedVersion: product.version, label: 'Trắng', code: 'TRANG', hexColor: '#ffffff' };
  add(ctx);
  ctx.query.set('expectedVersion', product.version);
  assert.throws(() => remove(ctx), error => error.code === 'PRODUCT_OPTION_VALUE_IN_USE');
  ctx.params.valueId = product.options.find(option => option.type === 'COLOR').values[1].id;
  remove(ctx);
  assert.equal(product.options.find(option => option.type === 'COLOR').values.length, 1);
  assert.deepEqual(db.shopOrders, oldOrders);
  ctx.body = { expectedVersion: product.version - 1, label: 'Màu mới', code: 'NEW' };
  const version = product.version;
  assert.throws(() => add(ctx), error => error.code === 'PRODUCT_VERSION_CONFLICT');
  assert.equal(product.version, version);
});

test('first size backfills a product without a size group and ordered SKU option changes remain blocked', () => {
  const db = buildSeed();
  const product = db.products[0];
  const shop = db.shops.find(row => row.id === product.shopId);
  product.options = [];
  product.variants.forEach(variant => { variant.selections = {}; });
  const ctx = { db, me: db.users.find(user => user.id === shop.ownerUserId), params: { shopId: shop.id, productId: product.id, optionType: 'SIZE' }, body: { expectedVersion: product.version, label: 'Freesize', code: 'FREE' }, query: new URLSearchParams() };
  const add = handler(sellerRoutes, 'POST', '/shops/{shopId}/products/{productId}/options/{optionType}/values');
  add(ctx);
  assert.ok(product.variants.every(variant => variant.selections.SIZE === 'FREE'));
  ctx.body = { expectedVersion: product.version, label: 'XL', code: 'XL' };
  add(ctx);
  const variant = product.variants[0];
  db.shopOrders.push({ items: [{ variantId: variant.id }] });
  ctx.params.variantId = variant.id;
  ctx.body = { expectedVersion: product.version, selections: { SIZE: 'XL' } };
  const change = handler(sellerRoutes, 'PUT', '/shops/{shopId}/products/{productId}/variants/{variantId}/options');
  assert.throws(() => change(ctx), error => error.code === 'PRODUCT_VARIANT_HAS_ORDERS');
  assert.equal(variant.selections.SIZE, 'FREE');
});

test('every open return status blocks receipt for its shop and does not affect a different shop', () => {
  const db = buildSeed();
  const so = db.shopOrders[0];
  so.status = 'DELIVERED';
  so.buyerReceivedConfirmedAt = null;
  db.shippingDisputes = [];
  db.returns = [];
  assert.equal(buyerReceiptState(db, so).receiptConfirmable, true);
  for (const status of ['REQUESTED', 'APPROVED', 'RETURNING', 'RECEIVED']) {
    db.returns = [{ id: 'active-return', shopOrderId: so.id, status, createdAt: new Date().toISOString() }];
    const state = buyerReceiptState(db, so);
    assert.equal(state.receiptConfirmable, false);
    assert.deepEqual(state.activeReturn, { id: 'active-return', status });
    assert.equal(buyerReceiptState(db, { ...so, id: 'another-shop-order', shipment: null }).receiptConfirmable, true);
  }
  for (const status of ['CANCELLED', 'REJECTED', 'REFUNDED']) {
    db.returns[0].status = status;
    assert.equal(buyerReceiptState(db, so).receiptConfirmable, true);
    assert.equal(buyerReceiptState(db, so).activeReturn, null);
  }
  db.shippingDisputes = [{ shopOrderId: so.id, status: 'OPEN' }];
  assert.equal(buyerReceiptState(db, so).receiptConfirmable, false);
});

test('an unapproved return blocks direct receipt requests without altering the claim or completing the order', () => {
  const db = buildSeed();
  const so = db.shopOrders.find(row => row.items.length);
  so.status = 'DELIVERED';
  so.buyerReceivedConfirmedAt = null;
  db.shippingDisputes = [];
  db.returns = [{ id: 'pending-return', shopOrderId: so.id, status: 'REQUESTED', createdAt: new Date().toISOString() }];
  const me = db.users.find(user => user.id === so.buyerId);
  const ctx = { db, me, params: { orderId: so.orderId, shopOrderId: so.id }, query: new URLSearchParams(), body: {} };
  const confirm = handler(buyerRoutes, 'POST', '/orders/{orderId}/shop-orders/{shopOrderId}/confirm-received');
  const before = orderResponse(db, db.orders.find(row => row.id === so.orderId));
  assert.equal(before.shops.find(row => row.id === so.id).receiptConfirmable, false);
  assert.throws(() => confirm(ctx), error => error.code === 'RETURN_IN_PROGRESS');
  assert.equal(so.status, 'DELIVERED');
  assert.equal(so.buyerReceivedConfirmedAt, null);
  assert.equal(db.returns[0].status, 'REQUESTED');
  db.returns[0].status = 'CANCELLED';
  assert.equal(buyerReceiptState(db, so).receiptConfirmable, true);
  const after = confirm(ctx);
  assert.equal(so.status, 'COMPLETED');
  assert.equal(after.shops.find(row => row.id === so.id).receiptConfirmable, false);
  const notifications = db.notifications.length;
  confirm(ctx);
  assert.equal(db.notifications.length, notifications);
});

test('demo bulk parcel prices match the real backend and keep one base fee per shop', () => {
  let previous = 0;
  for (let quantity = 1; quantity <= 99; quantity++) {
    const plan = estimateShipping('GHN', [{ quantity, weightGrams: 300, lengthMm: 300, widthMm: 200, heightMm: 30 }]);
    if (quantity <= 3) assert.equal(plan.feeMinor, [16500, 19000, 21500][quantity - 1]);
    assert.equal(plan.weightGram, 300 * quantity + 100);
    assert.equal(plan.feeMinor, mockFee(plan));
    assert.ok(plan.feeMinor >= previous);
    previous = plan.feeMinor;
  }
});

test('demo checkout freezes package and fee, seller edits cannot change the buyer total, and carrier cost is settled once', () => {
  const db = buildSeed();
  const me = db.users.find(user => user.email === 'khach@trendylab.vn');
  const shop = db.shops[0];
  const product = db.products.find(p => p.shopId === shop.id && p.status === 'ACTIVE');
  const variant = product.variants.find(v => v.status === 'ACTIVE');
  Object.assign(variant, { weightGrams: 300, lengthMm: 300, widthMm: 200, heightMm: 30, quantityOnHand: 100, quantityReserved: 0 });
  const ctx = { db, me, params: {}, query: new URLSearchParams(), body: {} };
  const cart = handler(buyerRoutes, 'GET', '/cart')(ctx);
  db.carts[me.id].items = [];
  ctx.body = { expectedVersion: cart.version, variantId: variant.id, quantity: 3 };
  const updated = handler(buyerRoutes, 'POST', '/cart/items')(ctx);
  const address = handler(buyerRoutes, 'GET', '/users/me/addresses')(ctx)[0];
  ctx.body = { expectedCartVersion: updated.version, addressId: address.id };
  const preview = handler(buyerRoutes, 'POST', '/checkout/preview')(ctx);
  assert.equal(preview.shippingFeeMinor, 21500);
  const plan = preview.shops[0].shippingPlan;
  assert.equal(plan.weightGram, 1000);
  variant.weightGrams = 900; // A later product edit cannot rewrite the checkout quote.
  ctx.body = { checkoutSnapshotId: preview.snapshotId, paymentMethod: 'COD' };
  const order = handler(buyerRoutes, 'POST', '/orders')(ctx);
  const so = db.shopOrders.find(row => row.orderId === order.id);
  assert.deepEqual(so.shippingPlan, plan);
  so.status = 'READY_TO_SHIP';
  ctx.me = db.users.find(user => user.id === shop.ownerUserId);
  ctx.params = { shopId: shop.id, shopOrderId: so.id };
  ctx.body = { ...plan, weightGram: 2000 };
  const quote = handler(sellerRoutes, 'POST', '/shops/{shopId}/orders/{shopOrderId}/shipping-quote')(ctx);
  assert.ok(quote.feeMinor > plan.feeMinor);
  const booked = handler(sellerRoutes, 'POST', '/shops/{shopId}/orders/{shopOrderId}/shipping-request')(ctx);
  assert.equal(booked.totalMinor, preview.grandTotalMinor);
  assert.deepEqual(booked.shippingPlan, plan);
  assert.equal(so.shipment.providerFeeMinor, quote.feeMinor);
  const before = shop.finance.account.availableBalanceMinor;
  settleShopOrder(db, so);
  const settlement = db.settlements.find(row => row.shopOrderId === so.id);
  assert.equal(settlement.carrierFeeMinor, quote.feeMinor);
  assert.equal(shop.finance.account.availableBalanceMinor - before,
    so.totalMinor - settlement.platformFeeMinor - quote.feeMinor);
  const after = shop.finance.account.availableBalanceMinor;
  settleShopOrder(db, so);
  assert.equal(shop.finance.account.availableBalanceMinor, after);
});

test('demo registration rejects existing and closed owners but allows staff without ownership', () => {
  const db = buildSeed();
  const shop = db.shops[0];
  const me = db.users.find(user => user.id === shop.ownerUserId);
  const ctx = { db, me, params: {}, query: new URLSearchParams(), body: {} };
  const eligible = handler(sellerRoutes, 'GET', '/seller/onboarding/eligibility');
  assert.equal(eligible(ctx).canStart, false);
  assert.throws(() => handler(sellerRoutes, 'POST', '/seller/onboarding')(ctx));
  shop.status = 'CLOSED';
  assert.equal(eligible(ctx).reason, 'SHOP_CLOSED');
  assert.throws(() => handler(sellerRoutes, 'POST', '/seller/onboarding')(ctx), error => error.code === 'SHOP_CLOSED');
  const staff = { id: 'registration-staff', status: 'ACTIVE', roles: ['CUSTOMER'] };
  db.users.push(staff);
  ctx.me = staff;
  assert.equal(eligible(ctx).canStart, true);
});

test('demo shop permissions and carrier endpoint match the real API', () => {
  const db = buildSeed();
  const shop = db.shops[0];
  const me = db.users.find((user) => user.id === shop.ownerUserId);
  const ctx = { db, me, params: { shopId: shop.id }, query: new URLSearchParams(), body: {} };
  const mine = handler(sellerRoutes, 'GET', '/shops/mine')(ctx).items.find((item) => item.id === shop.id);
  assert.ok(mine.myPermissions.includes('shop.profile.update'));
  assert.ok(mine.myPermissions.includes('shop.payout.request'));
  const carriers = handler(sellerRoutes, 'GET', '/shops/{shopId}/shipping-providers')(ctx);
  assert.ok(carriers.some((carrier) => carrier.enabled && carrier.available));
});

test('demo review star totals do not change with pagination or rating filtering', () => {
  const db = buildSeed();
  const productId = db.reviews[0].productId;
  const ctx = { db, params: { productId }, query: new URLSearchParams('rating=5&limit=1&offset=0') };
  const result = handler(authRoutes, 'GET', '/products/{productId}/reviews')(ctx);
  const all = db.reviews.filter((review) => review.productId === productId && review.status === 'PUBLISHED');
  assert.equal(result.summary.count, all.length);
  assert.equal(Object.values(result.summary.breakdown).reduce((sum, count) => sum + count, 0), all.length);
  assert.ok(result.items.every((review) => review.rating === 5));
});

test('demo own-order reviews are scoped to the authenticated buyer', () => {
  const db = buildSeed();
  const review = db.reviews[0];
  const so = db.shopOrders.find((order) => order.items.some((item) => item.id === review.orderItemId));
  const me = db.users.find((user) => user.id === review.buyerId);
  const ctx = { db, me, params: { orderId: so.orderId }, query: new URLSearchParams() };
  const result = handler(buyerRoutes, 'GET', '/orders/{orderId}/reviews')(ctx);
  assert.ok(result.some((item) => item.id === review.id));
  ctx.me = db.users.find((user) => user.id !== me.id);
  assert.throws(() => handler(buyerRoutes, 'GET', '/orders/{orderId}/reviews')(ctx));
});
