import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Breadcrumb from '../../components/common/Breadcrumb';
import Button from '../../components/common/Button';
import Icon from '../../components/common/Icon';
import SectionHeading from '../../components/common/SectionHeading';
import ProductCarousel from '../../components/ProductCarousel/ProductCarousel';
import ProductGrid from '../../components/ProductGrid/ProductGrid';
import NotFoundScreen from '../notFound/NotFoundScreen';
import { useLanguage } from '../../hooks/useLanguage';
import { getPublicShop } from '../../services/publicShopService';
import { normalizeText } from '../../services/searchService';
import ShopHeader from './components/ShopHeader';
import '../collection/CollectionScreen.css';
import './ShopScreen.css';

const CATEGORY_IDS = ['tops', 'bottoms', 'dresses'];
const TABS = ['home', 'all', 'bestSeller'];
const discountOf = (p) => (p.originalPrice > p.price ? 1 - p.price / p.originalPrice : 0);
const bySold = (a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0);
const byNewest = (a, b) => String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? ''));

// Sắp xếp trong tab "Tất cả sản phẩm" (làm trên trình duyệt vì danh sách đã tải đủ)
const SORTS = {
  newest: byNewest,
  bestSelling: bySold,
  priceAsc: (a, b) => a.price - b.price,
  priceDesc: (a, b) => b.price - a.price,
};

/**
 * Trang gian hàng: /shop/:shopId (id hoặc slug) — mở từ nút "Xem shop" (trang tìm kiếm, trang sản phẩm, trang chủ).
 *   [Đầu trang: thẻ hồ sơ shop | số liệu]                     (components/ShopHeader.jsx)
 *   [ Dạo | Tất cả sản phẩm | Bán chạy ]
 *   - Dạo:      Gợi ý cho bạn (băng chuyền) · Danh mục của shop · Đang giảm giá · Hàng mới về
 *   - Tất cả:   lọc danh mục + tìm trong shop + sắp xếp + lưới sản phẩm
 *   - Bán chạy: sản phẩm bán nhiều nhất trước
 * Tab / danh mục nằm trên đường dẫn (?tab=all&category=tops) -> gửi link vẫn mở đúng chỗ.
 * Dữ liệu: GET /shops/{id-or-slug}/public + GET /products?shopId=.
 * Shop bị khoá / đóng -> Backend trả 404 -> hiện "Không tìm thấy".
 */
function ShopScreen({ onAddToCart, onNotify }) {
  const { t } = useLanguage();
  const { shopId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [shop, setShop] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | success | error | notFound
  const [sort, setSort] = useState('newest');
  const [keyword, setKeyword] = useState('');
  const tabsRef = useRef(null);

  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'home';
  const category = CATEGORY_IDS.includes(searchParams.get('category')) ? searchParams.get('category') : 'all';

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await getPublicShop(shopId);
      setShop(data);
      setStatus(data ? 'success' : 'notFound');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  }, [shopId]);

  useEffect(() => {
    load();
  }, [load]);

  // Đổi tab / danh mục: ghi lên đường dẫn rồi cuộn tới thanh tab (không nhảy lên đầu trang)
  const go = useCallback(
    (next) => {
      const params = new URLSearchParams(searchParams);
      Object.entries(next).forEach(([key, value]) => {
        if (!value || (key === 'tab' && value === 'home') || (key === 'category' && value === 'all')) params.delete(key);
        else params.set(key, value);
      });
      setSearchParams(params, { replace: true });
      tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [searchParams, setSearchParams],
  );

  const all = useMemo(() => shop?.products ?? [], [shop]);

  const categories = useMemo(() => {
    const ids = new Set(all.map((p) => p.categoryRouteId).filter(Boolean));
    return CATEGORY_IDS.filter((id) => ids.has(id));
  }, [all]);

  const sections = useMemo(
    () => ({
      suggested: [...all].sort(bySold).slice(0, 12),
      sale: all.filter((p) => discountOf(p) > 0).sort((a, b) => discountOf(b) - discountOf(a)).slice(0, 12),
      newest: [...all].sort(byNewest).slice(0, 10),
      bestSeller: [...all].sort(bySold),
      tiles: categories.map((id) => {
        const items = all.filter((p) => p.categoryRouteId === id).sort(bySold);
        return { id, count: items.length, image: items.find((p) => p.image)?.image ?? null };
      }),
    }),
    [all, categories],
  );

  const filtered = useMemo(() => {
    const words = normalizeText(keyword).split(' ').filter(Boolean);
    const list = all.filter((p) => {
      if (category !== 'all' && p.categoryRouteId !== category) return false;
      if (words.length === 0) return true;
      const name = normalizeText(p.name);
      return words.every((word) => name.includes(word));
    });
    return [...list].sort(SORTS[sort]);
  }, [all, category, keyword, sort]);

  if (status === 'notFound') return <NotFoundScreen />;

  const shopPath = `/shop/${shopId}`;
  const tabLabel = (id) => t(`shopPage.tabs.${id}`);

  return (
    <>
      <Breadcrumb items={[{ label: t('breadcrumb.home'), to: '/' }, { label: shop?.name ?? t('common.loading') }]} />

      <div className="shop-page container">
        {status === 'loading' && <div className="shop-hero shop-hero--skeleton" aria-hidden="true" />}
        {status === 'error' && (
          <div className="shop-page__error" role="alert">
            <p>{t('market.shop.error')}</p>
            <Button variant="secondary" size="sm" onClick={load}>
              <Icon name="refresh" size={16} />
              {t('common.retry')}
            </Button>
          </div>
        )}

        {shop && status === 'success' && (
          <>
            <ShopHeader shop={shop} categories={categories} onNotify={onNotify} />

            <nav className="shop-tabs" ref={tabsRef} aria-label={t('shopPage.tabsLabel')}>
              {TABS.map((id) => (
                <Link
                  key={id}
                  to={id === 'home' ? shopPath : `${shopPath}?tab=${id}`}
                  replace
                  className={`shop-tabs__tab ${tab === id ? 'is-active' : ''}`}
                  aria-current={tab === id ? 'page' : undefined}
                >
                  {tabLabel(id)}
                </Link>
              ))}
            </nav>

            {tab === 'home' && (
              <div className="shop-home">
                {all.length === 0 ? (
                  <p className="shop-page__empty">{t('market.shop.empty')}</p>
                ) : (
                  <>
                    <section className="shop-home__section" aria-labelledby="shop-suggested">
                      <SectionHeading
                        id="shop-suggested"
                        align="split"
                        title={t('shopPage.sections.suggested')}
                        actionLabel={t('shopPage.viewAll')}
                        actionHref={`${shopPath}?tab=all`}
                      />
                      <ProductCarousel products={sections.suggested} onAddToCart={onAddToCart} />
                    </section>

                    {sections.tiles.length > 1 && (
                      <section className="shop-home__section" aria-labelledby="shop-categories">
                        <SectionHeading id="shop-categories" align="split" title={t('shopPage.sections.categories')} />
                        <ul className="shop-tiles">
                          {sections.tiles.map((tile) => (
                            <li key={tile.id}>
                              <button type="button" className="shop-tiles__tile" onClick={() => go({ tab: 'all', category: tile.id })}>
                                <Icon name="hanger" size={32} />
                                {tile.image && <img src={tile.image} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} />}
                                <span className="shop-tiles__label">
                                  <strong>{t(`nav.${tile.id}`)}</strong>
                                  <small>{t('searchShops.products', { count: tile.count })}</small>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {sections.sale.length > 0 && (
                      <section className="shop-home__section" aria-labelledby="shop-sale">
                        <SectionHeading id="shop-sale" align="split" title={t('shopPage.sections.sale')} />
                        <ProductCarousel products={sections.sale} onAddToCart={onAddToCart} />
                      </section>
                    )}

                    {/* Shop ít sản phẩm: "Gợi ý" đã hiện đủ -> bỏ "Hàng mới về" cho khỏi lặp */}
                    {all.length > sections.suggested.length && (
                      <section className="shop-home__section" aria-labelledby="shop-newest">
                        <SectionHeading
                          id="shop-newest"
                          align="split"
                          title={t('shopPage.sections.newest')}
                          actionLabel={t('shopPage.viewAll')}
                          actionHref={`${shopPath}?tab=all`}
                        />
                        <ProductGrid products={sections.newest} status="success" columns={5} onAddToCart={onAddToCart} />
                      </section>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === 'all' && (
              <section aria-label={tabLabel('all')}>
                <div className="shop-page__toolbar">
                  <div className="category-page__filters" role="group" aria-label={t('market.shop.filterLabel')}>
                    {['all', ...categories].map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={`category-chip ${category === id ? 'is-active' : ''}`}
                        aria-pressed={category === id}
                        onClick={() => go({ category: id })}
                      >
                        {id === 'all' ? t('market.shop.allProducts') : t(`nav.${id}`)}
                      </button>
                    ))}
                  </div>
                  <div className="shop-page__tools">
                    <label className="shop-page__search">
                      <Icon name="search" size={16} />
                      <span className="visually-hidden">{t('shopPage.searchInShop')}</span>
                      <input
                        type="search"
                        value={keyword}
                        placeholder={t('shopPage.searchInShop')}
                        onChange={(e) => setKeyword(e.target.value)}
                      />
                    </label>
                    <label className="shop-page__sort">
                      <span>{t('market.shop.sortLabel')}</span>
                      <select value={sort} onChange={(e) => setSort(e.target.value)}>
                        {Object.keys(SORTS).map((id) => (
                          <option key={id} value={id}>
                            {t(`shopPage.sort.${id}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
                <p className="shop-page__count" aria-live="polite">
                  {t('searchShops.products', { count: filtered.length })}
                </p>
                <ProductGrid
                  products={filtered}
                  status="success"
                  columns={5}
                  emptyMessage={keyword ? t('shopPage.noMatch', { query: keyword }) : t('market.shop.empty')}
                  onAddToCart={onAddToCart}
                />
              </section>
            )}

            {tab === 'bestSeller' && (
              <section aria-label={tabLabel('bestSeller')}>
                <ProductGrid
                  products={sections.bestSeller}
                  status="success"
                  columns={5}
                  emptyMessage={t('market.shop.empty')}
                  onAddToCart={onAddToCart}
                />
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default ShopScreen;
