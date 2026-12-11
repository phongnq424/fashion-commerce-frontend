import { ApiError, apiClient } from './apiClient';
import { getAllPublicProducts, getPublicProducts } from './catalogService';
import { normalizeText } from './searchService';

// =====================================================================
// THÔNG TIN SHOP CHO KHÁCH MUA (trang "Xem shop", thẻ shop ở trang sản phẩm, mục shop trên trang chủ)
//
// GET /shops/{shopId-or-slug}/public trả hồ sơ + thống kê công khai.
// GET /products?shopId= trả đúng catalog của shop; không còn quét toàn sàn cho trang gian hàng.
// =====================================================================

function groupShops(products) {
  const shops = new Map();
  products.forEach((product) => {
    if (!product.shopId) return;
    const shop = shops.get(product.shopId) ?? {
      id: product.shopId,
      name: product.shopName ?? '',
      slug: product.shopSlug ?? '',
      productCount: 0,
      images: [],
      products: [],
    };
    shop.productCount += 1;
    shop.products.push(product);
    if (product.image && shop.images.length < 3) shop.images.push(product.image);
    shops.set(product.shopId, shop);
  });
  return [...shops.values()];
}

// Mọi shop đang có sản phẩm bán, nhiều sản phẩm trước
export async function getPublicShops() {
  const shops = groupShops(await getAllPublicProducts());
  return shops.sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name, 'vi'));
}

// =====================================================================
// TÌM SHOP THEO TÊN (khối "Shop liên quan đến ..." trên trang /search, giống Shopee)
//
// Backend chưa có API tìm shop công khai -> lấy danh sách shop đang bán (suy ra từ GET /products),
// so khớp tên + slug trên trình duyệt (bỏ dấu, không phân biệt hoa thường, bỏ khoảng trắng:
// "trendylab", "trendy lab", "TRENDYLAB official" đều ra "TrendyLab Official"),
// rồi bổ sung số liệu công khai (logo, điểm đánh giá, đã bán...) qua GET /shops/{id}/public.
// Khi Backend có API (vd GET /shops?q=) chỉ cần thay phần lấy danh sách trong hàm này.
// =====================================================================
const SHOP_SEARCH_MIN_LENGTH = 2;
const SHOP_PREVIEW_PRODUCTS = 4;

function shopMatchScore(shop, words, compactQuery) {
  const name = normalizeText(shop.name);
  const slug = normalizeText(String(shop.slug ?? '').replace(/[-_]+/g, ' '));
  const compactName = name.replace(/ /g, '');
  const compactSlug = slug.replace(/ /g, '');
  const tokens = `${name} ${slug}`.split(' ').filter(Boolean);

  if (compactName === compactQuery || compactSlug === compactQuery) return 100; // trùng tên
  if (compactName.startsWith(compactQuery) || compactSlug.startsWith(compactQuery)) return 70; // đầu tên
  // Mọi từ gõ vào đều là đầu của 1 từ trong tên shop: "lam stu" -> "Lam Studio"
  if (words.every((word) => tokens.some((token) => token.startsWith(word)))) return 50;
  // Gõ liền: "trendylab" nằm trong "trendylabofficial" (chỉ khi từ khoá đủ dài, tránh khớp bừa)
  if (compactQuery.length >= 4 && (compactName.includes(compactQuery) || compactSlug.includes(compactQuery))) return 30;
  return 0;
}

/**
 * Tìm shop theo tên. Trả về [] khi từ khoá quá ngắn hoặc không có shop nào khớp.
 * Mỗi shop: { id, name, slug, logoUrl, productCount, saleCount, soldCount, reviewCount,
 *             averageRating, joinedAt, products: 4 sản phẩm bán chạy nhất (xem nhanh) }
 */
export async function searchPublicShops(query, { limit = 6 } = {}) {
  const words = normalizeText(query).split(' ').filter(Boolean);
  const compactQuery = words.join('');
  if (compactQuery.length < SHOP_SEARCH_MIN_LENGTH) return [];

  const shops = await getPublicShops();
  const matches = shops
    .map((shop) => ({ shop, score: shopMatchScore(shop, words, compactQuery) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.shop.productCount - a.shop.productCount)
    .slice(0, limit);

  return Promise.all(
    matches.map(async ({ shop }) => {
      // Số liệu công khai lỗi -> vẫn hiện shop với số liệu suy ra từ danh sách sản phẩm
      const stats = await getPublicShopStats(shop.id).catch(() => null);
      const products = [...shop.products]
        .sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0))
        .slice(0, SHOP_PREVIEW_PRODUCTS);
      return {
        id: shop.id,
        name: stats?.name ?? shop.name,
        slug: stats?.slug ?? shop.slug,
        logoUrl: stats?.logoUrl ?? null,
        productCount: stats?.productCount ?? shop.productCount,
        saleCount: stats?.saleCount ?? 0,
        soldCount: stats?.soldCount ?? shop.products.reduce((sum, p) => sum + (p.soldCount ?? 0), 0),
        reviewCount: stats?.reviewCount ?? 0,
        averageRating: stats?.averageRating ?? 0,
        joinedAt: stats?.joinedAt ?? null,
        products,
      };
    }),
  );
}

// 1 shop theo id hoặc slug. null = shop không tồn tại, bị khoá hoặc đã đóng.
export async function getPublicShop(shopIdOrSlug) {
  const shop = await getPublicShopProfile(shopIdOrSlug);
  if (!shop) return null;
  const products = await getPublicProducts({ shopId: shop.id });
  return {
    ...shop,
    saleCount: shop.saleProductCount ?? 0,
    images: [shop.logoUrl, shop.bannerUrl, ...products.map((product) => product.image)].filter(Boolean).slice(0, 3),
    products,
  };
}

async function getPublicShopProfile(shopIdOrSlug) {
  try {
    return await apiClient.get(`/shops/${encodeURIComponent(shopIdOrSlug)}/public`, { auth: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

// Số liệu hiển thị ở khối thông tin shop (trang chi tiết sản phẩm):
//   productCount  số sản phẩm đang bán
//   saleCount     số sản phẩm đang giảm giá
// Các số liệu này lấy trực tiếp từ public shop contract và cache theo shop trong phiên hiện tại.
const statsCache = new Map();

export function getPublicShopStats(shopId) {
  if (!statsCache.has(shopId)) {
    const request = (async () => {
      const shop = await getPublicShopProfile(shopId);
      if (!shop) return null;
      return {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        productCount: shop.productCount,
        saleCount: shop.saleProductCount ?? shop.saleCount ?? 0,
        soldCount: shop.soldCount ?? 0,
        reviewCount: shop.reviewCount ?? 0,
        averageRating: shop.averageRating ?? 0,
        joinedAt: shop.joinedAt ?? null,
        logoUrl: shop.logoUrl ?? null,
      };
    })().catch((error) => {
      statsCache.delete(shopId);
      throw error;
    });
    statsCache.set(shopId, request);
  }
  return statsCache.get(shopId);
}
