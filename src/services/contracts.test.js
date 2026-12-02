import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

// Exercise the real service code with a transport stub, without browser/Vite globals.
function service(path, exports, dependencies = {}) {
  const filename = fileURLToPath(new URL(path, import.meta.url));
  const source = readFileSync(filename, 'utf8')
    .replace(/^import[\s\S]*?;\s*/gm, '')
    .replace(/\bexport\s+(?=(?:async\s+)?function|const|class)/g, '');
  return vm.runInNewContext(`${source}\n;({${exports.join(',')}})`, {
    URLSearchParams, console, Date, ...dependencies,
  }, { filename });
}

test('payout sends the caller retry key in the required header', async () => {
  let sent;
  const { requestPayout } = service('./seller/financeService.js', ['requestPayout'], {
    enc: encodeURIComponent, apiClient: { post: (...args) => { sent = args; } },
  });
  await requestPayout('shop-1', { amountMinor: '100000', note: ' rent ', idempotencyKey: 'retry-key-123' });
  assert.equal(sent[0], '/shops/shop-1/finance/payouts');
  assert.equal(sent[1].amountMinor, 100000);
  assert.equal(sent[2].headers['Idempotency-Key'], 'retry-key-123');
});

test('seller pagination loads more than 500 rows and preserves explicit truncation', async () => {
  const { fetchAllSlices } = service('./seller/constants.js', ['fetchAllSlices']);
  const load = async ({ limit, offset }) => ({
    items: Array.from({ length: Math.min(limit, 651 - offset) }, (_, i) => offset + i),
    hasMore: offset + limit < 651,
  });
  const all = await fetchAllSlices(load);
  assert.equal(all.items.length, 651);
  assert.equal(all.hasMore, false);
  const capped = await fetchAllSlices(load, { maxPages: 2 });
  assert.equal(capped.items.length, 200);
  assert.equal(capped.hasMore, true);
  await assert.rejects(fetchAllSlices(async () => ({ items: [], hasMore: true })));
});

test('catalog follows backend cursors past product 300', async () => {
  let page = 0;
  const { getPublicProducts } = service('./catalogService.js', ['getPublicProducts'], {
    getCategories: async () => [], getCategoryRouteId: () => null, mapProductSummaryPage: (value) => value,
    apiClient: { get: async () => {
      page += 1;
      return { items: Array.from({ length: page === 4 ? 50 : 100 }, (_, i) => ({ id: page * 100 + i })),
        hasMore: page < 4, nextCursor: String(page) };
    } },
  });
  assert.equal((await getPublicProducts()).length, 350);
  assert.equal(page, 4);
});

test('catalog rejects a nonadvancing cursor instead of hanging', async () => {
  const { getPublicProducts } = service('./catalogService.js', ['getPublicProducts'], {
    getCategories: async () => [], getCategoryRouteId: () => null, mapProductSummaryPage: (value) => value,
    apiClient: { get: async () => ({ items: [{ id: 'one' }], hasMore: true, nextCursor: 'same' }) },
  });
  await assert.rejects(getPublicProducts(), /cursor/);
});

test('reviews use server star totals and fetch the requested rating after row 100', async () => {
  let path;
  const { getReviews } = service('./reviewService.js', ['getReviews'], {
    apiClient: { get: async (url) => {
      path = url;
      return { summary: { count: 150, averageRating: 4.8, breakdown: { 5: 120, 4: 30 } },
        items: [{ id: 'last', rating: 5 }], hasMore: true };
    } },
  });
  const result = await getReviews({ id: '00000000-0000-4000-8000-000000000001' }, { rating: 5, page: 22 });
  assert.match(path, /offset=105/);
  assert.match(path, /rating=5/);
  assert.equal(result.total, 150);
  assert.equal(result.breakdown[5], 120);
  assert.equal(result.hasMore, true);
});

test('support staff can load shop reviews without private product access', async () => {
  const paths = [];
  const { getShopReviews } = service('./seller/sellerReviewService.js', ['getShopReviews'], {
    enc: encodeURIComponent,
    getAllShopProducts: () => { throw new Error('Forbidden product endpoint must not be used'); },
    apiClient: { get: async (path) => {
      paths.push(path);
      return { items: [{ productName: 'Shirt', productImageUrl: 'https://example.com/shirt.jpg' }], hasMore: false };
    } },
  });
  const result = await getShopReviews('shop-1');
  assert.equal(result.items[0].productName, 'Shirt');
  assert.equal(paths.length, 1);
  assert.match(paths[0], /reviews/);
});

test('dispatch options only include the selected shop enabled and available carriers', async () => {
  let path;
  const { getShopShippingProviders } = service('./seller/shopService.js', ['getShopShippingProviders'], {
    enc: encodeURIComponent, apiClient: { get: async (url) => {
      path = url;
      return [{ code: 'GHN', enabled: true, available: true }, { code: 'GHTK', enabled: false, available: true },
        { code: 'OLD', enabled: true, available: false }];
    } },
  });
  const result = await getShopShippingProviders('shop-2');
  assert.equal(path, '/shops/shop-2/shipping-providers');
  assert.equal(result.length, 1);
  assert.equal(result[0].code, 'GHN');
});

test('own review state is fetched from the order API without local storage', async () => {
  let path;
  const { getOrderReviews } = service('./myReviewService.js', ['getOrderReviews'], {
    apiClient: { get: async (url) => { path = url; return [{ id: 'written-on-another-device' }]; } },
  });
  assert.equal((await getOrderReviews('order-1'))[0].id, 'written-on-another-device');
  assert.equal(path, '/orders/order-1/reviews');
});

test('notifications distinguish seller and buyer destinations and preserve the shop', () => {
  const { getNotificationLink } = service('./notificationService.js', ['getNotificationLink']);
  const payload = { returnId: 'return-1', shopId: 'shop-2' };
  assert.equal(getNotificationLink({ type: 'RETURN_REQUESTED', payload }), '/seller/returns/return-1?shopId=shop-2');
  assert.equal(getNotificationLink({ type: 'RETURN_APPROVED', payload }), '/account/returns/return-1');
  assert.equal(getNotificationLink({ type: 'REVIEW_SELLER_REPLIED', payload: { productId: 'product-1' } }), '/product/product-1#reviews');
  assert.equal(getNotificationLink({ type: 'SHOP_PAYOUT_PAID', payload: { shopId: 'shop-2' } }), '/seller/finance?shopId=shop-2');
  assert.equal(getNotificationLink({ payload: { targetPath: '//example.com' } }), null);
});
