import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSeed } from '../seed.js';
import { authRoutes } from './auth.js';
import { buyerRoutes } from './buyer.js';
import { sellerRoutes } from './seller.js';

const handler = (routes, method, path) => routes.find(([verb, route]) => method === verb && path === route)[2];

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
