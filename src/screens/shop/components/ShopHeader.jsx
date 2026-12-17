import { useState } from 'react';
import Icon from '../../../components/common/Icon';
import { useAuth } from '../../../hooks/useAuth';
import { useLanguage } from '../../../hooks/useLanguage';
import { useShopChat } from '../../../hooks/useShopChat';
import { LOCALES } from '../../../i18n';
import { formatCompact } from '../../../utils/format';

// "Tham gia: 3 tháng trước" theo ngôn ngữ đang chọn (Intl.RelativeTimeFormat)
function joinedAgo(iso, language) {
  if (!iso) return null;
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  const rtf = new Intl.RelativeTimeFormat(LOCALES[language] ?? 'vi-VN', { numeric: 'always' });
  if (days >= 365) return rtf.format(-Math.floor(days / 365), 'year');
  if (days >= 30) return rtf.format(-Math.floor(days / 30), 'month');
  return rtf.format(-days, 'day');
}

/**
 * Đầu trang gian hàng (tham khảo bố cục trang shop Shopee):
 *   ┌────────────────────────────┐  🛍 Sản phẩm: 27          📦 Đã bán: 2,4k
 *   │ (logo) Tên shop            │  ★ Đánh giá: 4.9 (120)    🏷 Đang giảm giá: 5
 *   │ [ Chat ]  [ Chia sẻ ]      │  📅 Tham gia: 3 tháng trước  ▦ Danh mục: Áo, Quần
 *   └────────────────────────────┘
 * Nền thẻ trái: ảnh bìa của shop (bannerUrl), chưa có thì ghép ảnh sản phẩm, phủ lớp tối để chữ trắng dễ đọc.
 * Chỉ hiện số liệu public shop contract có; người theo dõi / tỉ lệ phản hồi Backend chưa cung cấp.
 */
function ShopHeader({ shop, categories, onNotify }) {
  const { t, language } = useLanguage();
  const { user, openAuth } = useAuth();
  const { openChat } = useShopChat();
  const [copied, setCopied] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const initial = (shop.name || '?').trim().charAt(0).toUpperCase();
  const covers = shop.bannerUrl ? [shop.bannerUrl] : shop.products.map((p) => p.image).filter(Boolean).slice(0, 4);
  const rating = shop.reviewCount
    ? t('shopPage.stats.ratingValue', {
        rating: shop.averageRating.toFixed(1),
        count: formatCompact(shop.reviewCount, language),
      })
    : t('market.shopInfo.noRating');

  const stats = [
    { id: 'products', icon: 'bag', label: t('shopPage.stats.products'), value: formatCompact(shop.productCount ?? shop.products.length, language) },
    { id: 'sold', icon: 'package', label: t('shopPage.stats.sold'), value: formatCompact(shop.soldCount ?? 0, language) },
    { id: 'rating', icon: 'star', label: t('shopPage.stats.rating'), value: rating },
    { id: 'sale', icon: 'tag', label: t('shopPage.stats.onSale'), value: formatCompact(shop.saleCount ?? 0, language) },
    { id: 'joined', icon: 'calendar', label: t('shopPage.stats.joined'), value: joinedAgo(shop.joinedAt, language) },
    {
      id: 'categories',
      icon: 'grid',
      label: t('shopPage.stats.categories'),
      value: categories.length ? categories.map((id) => t(`nav.${id}`)).join(', ') : null,
    },
  ].filter((item) => item.value);

  const share = async () => {
    const url = `${window.location.origin}/shop/${shop.slug || shop.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onNotify?.('success', t('shopPage.linkCopied'));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('info', url);
    }
  };

  return (
    <section className="shop-hero" aria-labelledby="shop-title">
      <div className="shop-hero__card">
        <div className={`shop-hero__cover shop-hero__cover--${covers.length || 0}`} aria-hidden="true">
          {covers.map((src) => (
            <img key={src} src={src} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          ))}
        </div>
        <div className="shop-hero__identity">
          <span className="shop-hero__avatar" aria-hidden="true">
            {shop.logoUrl && !logoFailed ? <img src={shop.logoUrl} alt="" onError={() => setLogoFailed(true)} /> : initial}
          </span>
          <div className="shop-hero__names">
            <h1 id="shop-title" className="shop-hero__name">
              {shop.name}
            </h1>
            <p className="shop-hero__sub">
              <Icon name="check" size={14} />
              {t('market.shopInfo.subtitle')}
            </p>
          </div>
        </div>
        <div className="shop-hero__actions">
          <button
            type="button"
            className="shop-hero__btn shop-hero__btn--primary"
            onClick={() => (user ? openChat({ shop }) : openAuth('login'))}
          >
            <Icon name="chat" size={16} />
            {t('market.chat.button')}
          </button>
          <button type="button" className="shop-hero__btn" onClick={share}>
            <Icon name={copied ? 'check' : 'copy'} size={16} />
            {copied ? t('shopPage.copied') : t('shopPage.share')}
          </button>
        </div>
      </div>

      <div className="shop-hero__info">
        <dl className="shop-hero__stats">
          {stats.map((item) => (
            <div key={item.id} className="shop-hero__stat">
              <Icon name={item.icon} size={16} className="shop-hero__stat-icon" />
              <dt>{item.label}:</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
        {shop.description && <p className="shop-hero__desc">{shop.description}</p>}
      </div>
    </section>
  );
}

export default ShopHeader;
