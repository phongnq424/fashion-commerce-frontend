import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import { imageColorCode, imageColorValueId, priceError, validateVariantMatrix } from '../utils/productEditor.js';
import { sellerRegistrationState } from '../utils/sellerRegistration.js';

// Exercise the real service code with a transport stub, without browser/Vite globals.
test('VietQR countdown uses backend clock and never extends expiry after refresh', () => {
  const { paymentSecondsLeft, isTerminalQr } = service('./vietQrService.js', ['paymentSecondsLeft', 'isTerminalQr']);
  const now=Date.parse('2026-12-18T00:00:00Z');
  assert.equal(paymentSecondsLeft('2026-12-18T00:10:00Z', 0, now), 600);
  assert.equal(paymentSecondsLeft('2026-12-18T00:10:00Z', 30000, now), 570);
  assert.equal(paymentSecondsLeft('2026-12-18T00:10:00Z', 0, now+601000), 0);
  assert.equal(paymentSecondsLeft(null, 0, now), 0);
  assert.equal(isTerminalQr({ status: 'PENDING' }), false);
  for(const status of ['PAID','CANCELLED','EXPIRED','FAILED']) assert.equal(isTerminalQr({ status }), true);
  assert.equal(isTerminalQr({ status: 'PAID', orderStatus: 'CANCELLED' }), true);
});

test('VietQR browser APIs only read payment state and preserve abort signals', async () => {
  const calls=[], signal=new AbortController().signal;
  const apiClient={get:async(path,options)=>{calls.push({path,options});return {status:'PENDING'};}};
  const {getVietQr,getVietQrStatus}=service('./vietQrService.js',['getVietQr','getVietQrStatus'],{apiClient});
  assert.equal((await getVietQr('payment /id',signal)).status,'PENDING');
  await getVietQrStatus('id',signal);
  assert.equal(calls[0].path,'/payments/payment%20%2Fid/vietqr');
  assert.equal(calls[1].path,'/payments/id/vietqr/status');
  assert.equal(calls[0].options.signal,signal);
});

test('finance resolves QR cases with refund evidence without marking the order paid', async () => {
  const calls=[];
  const apiClient={get:async path=>calls.push({path}),post:async(path,body)=>calls.push({path,body})};
  const {getVietQrCases,getVietQrRefundAccount,resolveVietQrCase}=service('../../admin/src/services/platformService.js',['getVietQrCases','getVietQrRefundAccount','resolveVietQrCase'],{apiClient});
  await getVietQrCases({status:'OPEN',limit:20,offset:0});
  await getVietQrRefundAccount('case/id');
  await resolveVietQrCase('case/id','  Bank refund completed  ',' FT-123 ');
  assert.equal(calls[0].path,'/admin/payments/vietqr/cases?status=OPEN&limit=20&offset=0');
  assert.equal(calls[1].path,'/admin/payments/vietqr/cases/case%2Fid/refund-account');
  assert.equal(calls[2].path,'/admin/payments/vietqr/cases/case%2Fid/resolve');
  assert.equal(calls[2].body.refundReference,'FT-123');
  assert.equal(calls[2].body.note,'Bank refund completed');
});

function service(path, exports, dependencies = {}) {
  const filename = fileURLToPath(new URL(path, import.meta.url));
  const source = readFileSync(filename, 'utf8')
    .replace(/^import[\s\S]*?;\s*/gm, '')
    .replace(/import\.meta\.env/g, '({})')
    .replace(/\bexport\s+(?=(?:async\s+)?function|const|class)/g, '');
  return vm.runInNewContext(`${source}\n;({${exports.join(',')}})`, {
    URLSearchParams, console, Date, ...dependencies,
  }, { filename });
}

test('product colour images are independent of size and override filename guesses', () => {
  const { mapProductDetailResponse } = service('../mappers/productMapper.js', ['mapProductDetailResponse'], { guessColorHex: () => null });
  const product = {
    id: 'product', name: 'Shirt', options: [{ type: 'COLOR', values: [{ id: 'red', code: 'DO', label: 'Đỏ' }, { id: 'blue', code: 'XANH', label: 'Xanh' }] }],
    variants: [{ id: 'red-l', selections: { COLOR: 'DO', SIZE: 'L' }, priceMinor: 100000, availableQuantity: 3 }],
    images: [{ id: 'red-photo', colorValueId: 'red', variantId: null, url: '/red.jpg', storageKey: 'blue-name.jpg', primary: true, sortOrder: 0 },
      { id: 'blue-photo', colorValueId: 'blue', variantId: null, url: '/blue.jpg', primary: false, sortOrder: 1 }],
  };
  const result = mapProductDetailResponse(product);
  assert.equal(result.colors[0].image, '/red.jpg');
  assert.equal(result.colors[1].image, '/blue.jpg');
  assert.equal(imageColorCode(product.images[0], product), 'DO');
  assert.equal(imageColorValueId('DO', product), 'red');
  assert.equal(imageColorValueId('', product), null);
  assert.throws(() => imageColorValueId('REMOVED', product));
});

test('legacy SKU colour images remain readable and missing colours are not guessed from explicitly assigned photos', () => {
  const { mapProductDetailResponse } = service('../mappers/productMapper.js', ['mapProductDetailResponse'], { guessColorHex: () => null });
  const product = { id: 'p', name: 'Shirt', options: [{ type: 'COLOR', values: [{ id: 'r', code: 'RED', label: 'Red' }, { id: 'b', code: 'BLUE', label: 'Blue' }] }],
    variants: [{ id: 'sku', selections: { COLOR: 'RED' }, priceMinor: 10, availableQuantity: 1 }],
    images: [{ variantId: 'sku', url: '/legacy.jpg', sortOrder: 0, altText: 'Blue shirt' }] };
  assert.equal(imageColorCode(product.images[0], product), 'RED');
  const mapped = mapProductDetailResponse(product);
  assert.equal(mapped.colors[0].image, '/legacy.jpg');
  assert.equal(mapped.colors[1].image, null);
});

test('seller image upload, colour reassignment and batch prices use matching backend fields', async () => {
  const calls = [];
  const apiClient = Object.fromEntries(['post', 'patch', 'put'].map(method => [method, async (path, body) => { calls.push({ method, path, body }); }]));
  const { uploadProductImage, updateImageColor, updateVariantPrices } = service('./seller/sellerProductService.js', ['uploadProductImage', 'updateImageColor', 'updateVariantPrices'], { apiClient, enc: encodeURIComponent, FormData });
  await uploadProductImage('shop', 'p', new Blob(['file'], { type: 'image/png' }), { expectedVersion: 2, colorValueId: 'red', primary: true });
  assert.equal(calls[0].body.get('colorValueId'), 'red');
  assert.equal(calls[0].body.get('expectedVersion'), '2');
  await updateImageColor('shop', 'p', 'photo', { expectedVersion: 3, colorValueId: null });
  assert.equal(calls[1].path, '/shops/shop/products/p/images/photo/color');
  assert.equal(calls[1].body.colorValueId, null);
  await updateVariantPrices('shop', 'p', { expectedVersion: 4, items: [{ variantId: 'v', priceMinor: 159000, compareAtPriceMinor: null }] });
  assert.equal(calls[2].path, '/shops/shop/products/p/variants/prices');
  assert.equal(calls[2].body.items[0].priceMinor, 159000);
});

test('invalid variant prices, duplicate SKU and empty combinations are caught before saving', () => {
  const row = { sellerSku: 'SKU-1', priceMinor: 159000, compareAtPriceMinor: null, weightGrams: 300, initialStock: 0, reorderPoint: 5 };
  assert.equal(validateVariantMatrix({ variants: [row] }), null);
  assert.equal(validateVariantMatrix({ variants: [row, { ...row, sellerSku: 'sku-1' }] }), 'skuDuplicated');
  assert.equal(validateVariantMatrix({ variants: [] }), 'variantCount');
  assert.equal(priceError({ priceMinor: '', compareAtPriceMinor: '' }), 'price');
  assert.equal(priceError({ priceMinor: 159000, compareAtPriceMinor: 100000 }), 'comparePrice');
  assert.equal(validateVariantMatrix({ variants: [{ ...row, weightGrams: 0 }] }), 'weight');
});

test('seller registration uses server ownership eligibility rather than absence of a draft', () => {
  assert.equal(sellerRegistrationState({ canStart: true, reason: 'AVAILABLE' }, null), 'available');
  for (const reason of ['SHOP_OWNER_LIMIT_REACHED', 'SHOP_CLOSED', 'SELLER_ALREADY_APPROVED']) {
    assert.equal(sellerRegistrationState({ canStart: false, reason }, null), 'blocked');
    assert.equal(sellerRegistrationState({ canStart: false, reason }, { id: 'old', status: 'COMPLETED' }), 'blocked');
  }
  for (const status of ['DRAFT', 'REJECTED', 'PENDING_REVIEW']) {
    assert.equal(sellerRegistrationState({ canStart: false, reason: 'SELLER_ONBOARDING_ACTIVE_EXISTS', onboardingId: 'o' }, { id: 'o', status }), status === 'PENDING_REVIEW' ? 'pending' : 'draft');
  }
  assert.equal(sellerRegistrationState(null, null), 'unavailable');
  assert.equal(sellerRegistrationState({ canStart: false, reason: 'SELLER_ONBOARDING_ACTIVE_EXISTS', onboardingId: 'new' }, { id: 'stale', status: 'DRAFT' }), 'unavailable');
});

test('seller registration eligibility is read from its dedicated authenticated endpoint', async () => {
  let path;
  const { getRegistrationEligibility } = service('./seller/onboardingService.js', ['getRegistrationEligibility'], {
    apiClient: { get: async url => { path = url; return { canStart: false, reason: 'SHOP_CLOSED' }; } },
  });
  assert.equal((await getRegistrationEligibility()).reason, 'SHOP_CLOSED');
  assert.equal(path, '/seller/onboarding/eligibility');
});

test('simultaneous identical GETs share transport only until completion and never across users', async () => {
  let token = 'first-user';
  let release;
  let calls = 0;
  const { apiClient } = service('./apiClient.js', ['apiClient'], {
    Headers, FormData,
    readAuthSession: () => ({ accessToken: token }),
    fetch: () => { calls++; return new Promise((resolve) => { release = () => resolve(new Response('{}')); }); },
  });
  const first = apiClient.get('/products');
  const duplicate = apiClient.get('/products');
  assert.equal(first, duplicate);
  assert.equal(calls, 1);
  release(); await first;
  const next = apiClient.get('/products');
  assert.equal(calls, 2);
  release(); await next;
  const oldUser = apiClient.get('/products'); const finishOld = release;
  token = 'second-user';
  const newUser = apiClient.get('/products');
  assert.equal(calls, 4);
  finishOld(); release(); await Promise.all([oldUser, newUser]);
});

test('GET with caller cancellation does not share transport and failed GETs can be retried', async () => {
  let calls = 0;
  const { apiClient } = service('./apiClient.js', ['apiClient'], {
    Headers, FormData, readAuthSession: () => null,
    fetch: async () => { calls++; return new Response('{}', { status: calls < 3 ? 500 : 200 }); },
  });
  await Promise.allSettled([apiClient.get('/products', { signal: new AbortController().signal }),
    apiClient.get('/products', { signal: new AbortController().signal })]);
  assert.equal(calls, 2);
  await apiClient.get('/products');
  assert.equal(calls, 3);
});

test('public catalog GETs also share transport and never send an Authorization header', async () => {
  let calls = 0; let release;
  const { apiClient } = service('./apiClient.js', ['apiClient'], {
    Headers, FormData, readAuthSession: () => ({ accessToken: 'signed-in' }),
    fetch: (path, options) => {
      calls++; assert.equal(options.headers.has('Authorization'), false);
      return new Promise((resolve) => { release = () => resolve(new Response('{}')); });
    },
  });
  const first = apiClient.get('/products', { auth: false });
  const duplicate = apiClient.get('/products', { auth: false });
  assert.equal(first, duplicate); assert.equal(calls, 1);
  release(); await first;
});

test('a mutation invalidates a pending GET and its late completion cannot remove the fresh request', async () => {
  const finishes = [];
  const { apiClient } = service('./apiClient.js', ['apiClient'], {
    Headers, FormData, readAuthSession: () => null,
    fetch: (path, options) => options.method === 'GET'
      ? new Promise((resolve) => finishes.push(() => resolve(new Response('{}'))))
      : Promise.resolve(new Response('{}')),
  });
  const stale = apiClient.get('/cart');
  await apiClient.post('/cart/items', { quantity: 1 });
  const fresh = apiClient.get('/cart');
  assert.notEqual(stale, fresh);
  finishes[0](); await stale;
  assert.equal(apiClient.get('/cart'), fresh);
  finishes[1](); await fresh;
});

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

test('avatar upload uses authenticated backend multipart and never writes image data to localStorage', async () => {
  const calls = [];
  const expected = { avatarKey: 'cloudinary-key', avatarUrl: 'https://images.example/avatar.jpg' };
  const { saveAvatar, removeAvatar } = service('./avatarService.js', ['saveAvatar', 'removeAvatar'], {
    Blob, FormData, Uint8Array, atob,
    localStorage: { setItem: () => assert.fail('Avatar image must not be stored in the browser') },
    squareImageDataUrl: async () => 'data:image/jpeg;base64,AQID',
    apiClient: { post: async (...args) => { calls.push(args); return expected; },
      delete: async (path) => { calls.push([path]); return { avatarKey: null, avatarUrl: null }; } },
  });
  assert.equal(await saveAvatar({}), expected);
  assert.equal(calls[0][0], '/users/me/avatar');
  const image = calls[0][1].get('file');
  assert.equal(image.type, 'image/jpeg'); assert.equal(image.size, 3);
  assert.deepEqual(await removeAvatar(), { avatarKey: null, avatarUrl: null });
  assert.equal(calls[1][0], '/users/me/avatar');
});

test('legacy avatar moves only for its signed-in owner and is removed locally only after successful upload', async () => {
  let current = 'owner'; let fail = true; const deleted = []; const paths = [];
  const { migrateLegacyAvatar } = service('./avatarService.js', ['migrateLegacyAvatar'], {
    Blob, FormData, Uint8Array, atob,
    STORAGE_KEYS: { avatarPrefix: 'fc-avatar:' },
    readAuthSession: () => ({ user: { id: current } }),
    localStorage: { getItem: () => 'data:image/jpeg;base64,AQID', removeItem: (key) => deleted.push(key) },
    apiClient: { post: async (path) => { paths.push(path); if (fail) throw new Error('offline'); return { avatarUrl: 'https://images.example/avatar.jpg' }; } },
  });
  assert.equal(await migrateLegacyAvatar('someone-else'), null); assert.equal(paths.length, 0);
  await assert.rejects(migrateLegacyAvatar('owner')); assert.equal(deleted.length, 0);
  fail = false;
  await migrateLegacyAvatar('owner');
  assert.equal(paths.at(-1), '/users/me/avatar?onlyIfEmpty=true');
  assert.deepEqual(deleted, ['fc-avatar:owner']);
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
  assert.equal(getNotificationLink({ type: 'REVIEW_CREATED', payload: { productId: 'product-1', shopId: 'shop-2' } }), '/seller/reviews?shopId=shop-2');
  assert.equal(getNotificationLink({ type: 'SHIPMENT_EXCEPTION', payload: { shopOrderId: 'so-1', shopId: 'shop-2' } }), '/seller/orders/so-1?shopId=shop-2');
  assert.equal(getNotificationLink({ payload: { targetPath: '//example.com' } }), null);
});
