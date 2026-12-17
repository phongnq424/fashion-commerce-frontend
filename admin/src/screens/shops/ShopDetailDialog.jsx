import { useCallback, useEffect, useState } from 'react';
import Button from '@shared/components/common/Button';
import Dialog from '@shared/components/common/Dialog';
import Icon from '@shared/components/common/Icon';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { formatPrice } from '@shared/utils/format';
import { formatDateTime, statusTone } from '@shared/utils/status';
import { getShop, getShopFinanceSettings, getUser } from '../../services/platformService';

// Web mua sắm (app khác, cổng khác) — giống AdminLayout. Đổi trong admin/.env: VITE_SHOP_URL=...
const SHOP_URL = import.meta.env.VITE_SHOP_URL || 'http://localhost:5173';

const joinAddress = (a) => (a ? [a.addressLine1, a.addressLine2, a.ward, a.district, a.province].filter(Boolean).join(', ') : '');

/**
 * Xem thông tin 1 shop (Quản trị sàn -> Shop -> bấm tên shop / "Chi tiết").
 *   GET /admin/shops/{id}                         thông tin shop (bắt buộc)
 *   GET /admin/users/{ownerUserId}                chủ shop          (không có quyền -> ẩn)
 *   GET /admin/finance/shops/{id}/settings        phí sàn           (không có quyền -> ẩn)
 * - actions: các hành động hợp lệ theo trạng thái (SUSPEND / REACTIVATE / CLOSE)
 * - onAction(shop, action), onFee(shop): trang cha mở hộp thoại xác nhận / chỉnh phí
 */
function ShopDetailDialog({ shopId, actions = [], onClose, onAction, onFee }) {
  const { t, language } = useLanguage();
  const [data, setData] = useState(null); // { shop, owner, finance }
  const [status, setStatus] = useState('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const shop = await getShop(shopId);
      const [owner, finance] = await Promise.all([
        shop.ownerUserId ? getUser(shop.ownerUserId).catch(() => null) : null,
        getShopFinanceSettings(shopId).catch(() => null),
      ]);
      setData({ shop, owner, finance });
      setStatus('success');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  }, [shopId]);

  useEffect(() => {
    load();
  }, [load]);

  const shop = data?.shop;
  const owner = data?.owner;
  const finance = data?.finance;
  const pickup = shop?.pickupAddress;

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={shop?.name ?? t('market.admin.shops.detail')}
      footer={
        shop && (
          <>
            <Button as="a" variant="ghost" className="shop-detail__web" href={`${SHOP_URL}/shop/${shop.id}`} target="_blank" rel="noreferrer">
              <Icon name="external" size={16} />
              {t('market.admin.shops.viewOnWeb')}
            </Button>
            {shop.status === 'ACTIVE' && (
              <Button variant="outline" onClick={() => onFee(shop)}>{t('market.admin.shops.fee')}</Button>
            )}
            {actions.map((a) => (
              <Button key={a} variant="outline" className={a === 'REACTIVATE' ? undefined : 'btn--danger-outline'} onClick={() => onAction(shop, a)}>
                {t(`market.admin.shops.actions.${a}`)}
              </Button>
            ))}
          </>
        )
      }
    >
      {status === 'loading' && <div className="account-skeleton" />}
      {status === 'error' && (
        <div className="empty-state empty-state--error">
          <p>{t('account.loadError')}</p>
          <Button variant="secondary" size="sm" onClick={load}>{t('common.retry')}</Button>
        </div>
      )}
      {status === 'success' && shop && (
        <div className="user-detail">
          {/* 1. Ảnh bìa + logo + tên / đường dẫn + trạng thái */}
          <header className="shop-detail__hero">
            <div className="shop-detail__banner">
              {shop.bannerUrl && <img src={shop.bannerUrl} alt="" />}
            </div>
            <div className="shop-detail__identity">
              <span className="shop-detail__logo">
                {shop.logoUrl ? <img src={shop.logoUrl} alt="" /> : <Icon name="store" size={26} />}
              </span>
              <div className="shop-detail__titles">
                <span className="shop-detail__name">{shop.name}</span>
                <span className="shop-detail__slug">/{shop.slug}</span>
              </div>
              <StatusBadge tone={statusTone(shop.status)}>{t(`seller.shopStatus.${shop.status}`, { defaultValue: shop.status })}</StatusBadge>
            </div>
          </header>

          {/* 2 cột: [giới thiệu · liên hệ · địa chỉ lấy hàng | chủ shop · phí sàn · mốc thời gian] */}
          <div className="shop-detail__body">
            <div className="shop-detail__main">
              <section className="admin-detail__section">
                <h3 className="admin-detail__title"><Icon name="info" size={16} />{t('market.admin.shops.about')}</h3>
                <p className="shop-detail__desc">{shop.description || t('market.admin.shops.noDescription')}</p>
              </section>

              <section className="admin-detail__section">
                <h3 className="admin-detail__title"><Icon name="phone" size={16} />{t('market.admin.shops.contact')}</h3>
                <ul className="shop-detail__contacts">
                  <li>
                    <span className="shop-detail__contact-icon"><Icon name="mail" size={16} /></span>
                    <span><small>{t('market.admin.shops.contactEmail')}</small>{shop.contactEmail || '—'}</span>
                  </li>
                  <li>
                    <span className="shop-detail__contact-icon"><Icon name="phone" size={16} /></span>
                    <span><small>{t('market.admin.shops.contactPhone')}</small>{shop.contactPhone || '—'}</span>
                  </li>
                </ul>
              </section>

              <section className="admin-detail__section">
                <h3 className="admin-detail__title"><Icon name="mapPin" size={16} />{t('market.admin.shops.pickupAddress')}</h3>
                {pickup ? (
                  <div className="shop-detail__address">
                    <strong>{pickup.contactName}</strong>
                    {pickup.contactPhone && <span className="shop-detail__muted"> · {pickup.contactPhone}</span>}
                    <p>{joinAddress(pickup)}</p>
                  </div>
                ) : (
                  <p className="admin-detail__hint">—</p>
                )}
              </section>
            </div>

            <aside className="shop-detail__side">
              {owner && (
                <section className="shop-detail__block">
                  <h4 className="shop-detail__label">{t('market.admin.shops.owner')}</h4>
                  <div className="shop-detail__owner">
                    <span className="user-detail__avatar" aria-hidden="true">
                      {(owner.displayName || owner.email || '?').trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="user-detail__identity">
                      <span className="user-detail__email">{owner.displayName || owner.email}</span>
                      {owner.displayName && <span className="user-detail__unverified">{owner.email}</span>}
                    </div>
                  </div>
                </section>
              )}

              {finance && (
                <section className="shop-detail__block">
                  <h4 className="shop-detail__label">{t('market.admin.shops.fee')}</h4>
                  <div className="shop-detail__stats">
                    <div><strong>{finance.platformFeeRateBp / 100}%</strong><span>{t('market.admin.shops.feeRate')}</span></div>
                    <div><strong>{formatPrice(finance.minimumPayoutMinor, language)}</strong><span>{t('market.admin.shops.minPayoutShort')}</span></div>
                  </div>
                </section>
              )}

              <section className="shop-detail__block">
                <h4 className="shop-detail__label">{t('market.admin.shops.timeline')}</h4>
                <dl className="shop-detail__timeline">
                  <div><dt>{t('market.admin.users.createdAt')}</dt><dd>{formatDateTime(shop.createdAt, language) || '—'}</dd></div>
                  <div><dt>{t('market.admin.shops.activatedAt')}</dt><dd>{formatDateTime(shop.activatedAt, language) || '—'}</dd></div>
                  {shop.suspendedAt && (
                    <div className="is-danger"><dt>{t('market.admin.shops.suspendedAt')}</dt><dd>{formatDateTime(shop.suspendedAt, language)}</dd></div>
                  )}
                  <div><dt>{t('market.admin.shops.updatedAt')}</dt><dd>{formatDateTime(shop.updatedAt, language) || '—'}</dd></div>
                </dl>
              </section>
            </aside>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export default ShopDetailDialog;
