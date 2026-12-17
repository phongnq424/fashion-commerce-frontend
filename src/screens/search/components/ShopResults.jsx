import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../../components/common/Icon';
import { useLanguage } from '../../../hooks/useLanguage';
import { searchPublicShops } from '../../../services/publicShopService';
import { formatCompact, formatPrice, getDiscountPercent } from '../../../utils/format';
import './ShopResults.css';

/**
 * Khối "SHOP LIÊN QUAN ĐẾN “từ khoá”" ở đầu trang /search (tham khảo bố cục Shopee):
 *
 *   SHOP LIÊN QUAN ĐẾN "lam"                                   Thêm kết quả (2) ›
 *   ┌───────────────────────┬──────────┬──────────┬──────────┬──────────┐
 *   │  (logo)  Lam Studio   │  [ảnh]   │  [ảnh]   │  [ảnh]   │  [ảnh]   │
 *   │  ★ 4.9 | 12 sản phẩm  │  tên SP  │  tên SP  │  tên SP  │  tên SP  │
 *   │     [ Xem shop ]      │  giá     │  giá     │  giá     │  giá     │
 *   └───────────────────────┴──────────┴──────────┴──────────┴──────────┘
 *
 * - Không có shop nào khớp (hoặc đang tải / lỗi) -> không hiện gì, trang tìm kiếm sản phẩm vẫn chạy bình thường.
 * - Nhiều shop khớp: mặc định hiện shop khớp nhất, bấm "Thêm kết quả" để xem các shop còn lại.
 * - "Xem shop" -> /shop/:shopId (ShopScreen).
 */
function ShopResults({ query }) {
  const { t } = useLanguage();
  // Kết quả gắn với từ khoá đã tìm -> đổi từ khoá thì kết quả cũ tự ẩn, không cần xoá state
  const [result, setResult] = useState({ query: '', shops: [] });
  const [expandedFor, setExpandedFor] = useState(null);
  const shops = result.query === query ? result.shops : [];
  const expanded = expandedFor === query;

  useEffect(() => {
    if (!query) return undefined;
    let active = true;
    searchPublicShops(query)
      .then((items) => active && setResult({ query, shops: items }))
      .catch((error) => console.warn('[Search] Không tìm được shop', error));
    return () => {
      active = false;
    };
  }, [query]);

  if (shops.length === 0) return null;
  const visible = expanded ? shops : shops.slice(0, 1);
  const more = shops.length - 1;

  return (
    <section className="shop-results" aria-labelledby="shop-results-title">
      <header className="shop-results__head">
        <h2 id="shop-results-title" className="shop-results__title">
          {t('searchShops.title')} <mark>“{query}”</mark>
        </h2>
        {more > 0 && (
          <button
            type="button"
            className="shop-results__more"
            aria-expanded={expanded}
            onClick={() => setExpandedFor(expanded ? null : query)}
          >
            {expanded ? t('searchShops.less') : t('searchShops.more', { count: more })}
            <Icon name={expanded ? 'chevronUp' : 'chevronRight'} size={16} />
          </button>
        )}
      </header>

      <ul className="shop-results__list">
        {visible.map((shop) => (
          <li key={shop.id}>
            <ShopResultCard shop={shop} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShopResultCard({ shop }) {
  const { t, language } = useLanguage();
  const initial = (shop.name || '?').trim().charAt(0).toUpperCase();
  const shopUrl = `/shop/${shop.id}`;

  return (
    <article className="shop-result">
      <div className="shop-result__profile">
        <Link to={shopUrl} className="shop-result__avatar" tabIndex={-1} aria-hidden="true">
          {shop.logoUrl ? <img src={shop.logoUrl} alt="" /> : initial}
        </Link>
        <h3 className="shop-result__name">
          <Link to={shopUrl}>{shop.name}</Link>
        </h3>
        <p className="shop-result__meta">
          <span className="shop-result__rating">
            <Icon name="star" size={14} filled />
            {shop.reviewCount ? shop.averageRating.toFixed(1) : t('market.shopInfo.noRating')}
          </span>
          <span className="shop-result__sep" aria-hidden="true" />
          <span>{t('searchShops.products', { count: formatCompact(shop.productCount ?? 0, language) })}</span>
        </p>
        {shop.soldCount > 0 && (
          <p className="shop-result__sub">{t('searchShops.sold', { count: formatCompact(shop.soldCount, language) })}</p>
        )}
        <Link to={shopUrl} className="shop-result__btn">
          <Icon name="store" size={16} />
          {t('market.shop.view')}
        </Link>
      </div>

      {shop.products.length > 0 && (
        <ul className="shop-result__products" aria-label={t('searchShops.topProducts', { name: shop.name })}>
          {shop.products.map((product) => {
            const discount = getDiscountPercent(product.price, product.originalPrice);
            return (
              <li key={product.id}>
                <Link to={`/product/${product.id}`} className="shop-result__product">
                  <span className="shop-result__thumb">
                    {product.image && <img src={product.image} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} />}
                    <Icon name="hanger" size={28} />
                    {discount > 0 && <span className="shop-result__discount">-{discount}%</span>}
                  </span>
                  <span className="shop-result__product-name">{product.name}</span>
                  <span className="shop-result__product-foot">
                    <span className="shop-result__price">{formatPrice(product.price, language)}</span>
                    {product.soldCount > 0 && (
                      <span className="shop-result__sold">
                        {t('searchShops.soldShort', { count: formatCompact(product.soldCount, language) })}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

export default ShopResults;
