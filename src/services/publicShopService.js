import { ApiError, apiClient } from './apiClient';
import { getAllPublicProducts, getPublicProducts } from './catalogService';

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
