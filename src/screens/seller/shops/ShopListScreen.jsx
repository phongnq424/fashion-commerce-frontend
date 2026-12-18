import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../../../components/common/Button';
import Dialog from '../../../components/common/Dialog';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import StatusBadge from '../../../components/common/StatusBadge';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { leaveShop } from '../../../services/seller/staffService';
import { formatDateTime, statusTone } from '../../../utils/status';
import { ShopAvatar } from '../components/SellerLayout';
import SellerPage from '../components/SellerPage';

/**
 * /seller/shops — Các shop của tôi (GET /shops/mine): shop tôi làm chủ + shop tôi là nhân viên.
 * Bấm "Vào shop" -> chọn shop đó cho cả Seller Center.
 */
// Nút góc phải: tuỳ trạng thái đăng ký (xem SellerProvider.registration)
function RegisterAction({ registration }) {
  const { t } = useLanguage();
  if (registration === 'new') {
    return (
      <Button as={Link} to="/seller/register">
        <Icon name="plus" size={18} />
        {t('seller.shops.register')}
      </Button>
    );
  }
  if (registration === 'continue') {
    return (
      <Button as={Link} to="/seller/register">
        <Icon name="edit" size={18} />
        {t('seller.welcome.continue')}
      </Button>
    );
  }
  if (registration === 'pending') {
    return (
      <Button as={Link} to="/seller/register/status" variant="outline">
        <Icon name="clock" size={18} />
        {t('seller.noShop.viewStatus')}
      </Button>
    );
  }
  return null;
}

function ShopListScreen() {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { shops, shopId, selectShop, refreshShops, onboarding, registration, ownedShops } = useSeller();
  const [leaving, setLeaving] = useState(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState(false);

  const confirmLeave = async () => {
    if (!leaving) return;
    setLeaveBusy(true);
    setLeaveError(false);
    try {
      await leaveShop(leaving.id);
      await refreshShops();
      setLeaving(null);
    } catch {
      setLeaveError(true);
    } finally {
      setLeaveBusy(false);
    }
  };

  return (
    <SellerPage
      title={t('seller.shops.title')}
      subtitle={t('seller.shops.subtitle', { count: shops.length })}
      actions={<RegisterAction registration={registration} />}
    >
      {shops.length === 0 ? (
        <div className="account-card">
          <EmptyState
            icon="store"
            title={t('seller.noShop.title')}
            text={t('seller.noShop.text')}
            action={<Button as={Link} to="/seller">{['DRAFT', 'REJECTED'].includes(onboarding?.status) ? t('seller.welcome.continue') : t('seller.noShop.start')}</Button>}
          />
        </div>
      ) : (
        <ul className="shop-cards">
          {shops.map((shop) => (
            <li key={shop.id} className={`account-card shop-card ${shop.id === shopId ? 'shop-card--current' : ''}`}>
              <div className="shop-card__head">
                <ShopAvatar shop={shop} size={48} />
                <div>
                  <p className="shop-card__name">{shop.name}</p>
                  <p className="cell-sub">/{shop.slug}</p>
                </div>
                <StatusBadge tone={statusTone(shop.status)}>{t(`seller.shopStatus.${shop.status}`)}</StatusBadge>
              </div>
              <div className="role-chips">
                {shop.myRoles.map((role) => (
                  <span key={role} className={`role-chip ${role === 'SHOP_OWNER' ? 'role-chip--owner' : ''}`}>
                    {t(`seller.roles.${role}`)}
                  </span>
                ))}
              </div>
              {shop.activatedAt && <p className="cell-sub">{t('seller.shops.activatedAt', { date: formatDateTime(shop.activatedAt, language) })}</p>}
              <Button
                variant={shop.id === shopId ? 'outline' : 'primary'}
                fullWidth
                onClick={() => {
                  selectShop(shop.id);
                  navigate('/seller');
                }}
              >
                {shop.id === shopId ? t('seller.shops.current') : t('seller.shops.enter')}
              </Button>
              {shop.myRoles.includes('SHOP_STAFF') && (
                <Button variant="outline" fullWidth className="btn--danger-outline" onClick={() => setLeaving(shop)}>
                  {t('seller.staff.leave')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Đã là chủ shop -> giải thích vì sao không có nút đăng ký (BE: mỗi tài khoản chỉ được duyệt mở 1 shop) */}
      {registration === 'owner' && (
        <p className="seller-note shop-cards__limit">
          <Icon name="info" size={18} />
          <span>
            {t('seller.shops.oneShopLimit', { name: ownedShops[0]?.name ?? '' })}
            {ownedShops.some((item) => item.status !== 'ACTIVE') && <> {t('seller.shops.reopenHint')}</>}
          </span>
        </p>
      )}
      <Link to="/seller/invitations" className="seller-note shop-cards__invite">
        <Icon name="mail" size={18} />
        <span>{t('seller.shops.invitationsHint')}</span>
      </Link>
      <Dialog
        open={Boolean(leaving)}
        onClose={() => !leaveBusy && setLeaving(null)}
        title={t('seller.staff.leave')}
        description={t('seller.staff.leaveText')}
        footer={<>
          <Button variant="ghost" disabled={leaveBusy} onClick={() => setLeaving(null)}>{t('common.cancel')}</Button>
          <Button className="btn--danger" disabled={leaveBusy} onClick={confirmLeave}>{t('seller.staff.leave')}</Button>
        </>}
      >
        {leaveError && <p className="seller-note seller-note--warning">{t('account.actionError')}</p>}
      </Dialog>
    </SellerPage>
  );
}

export default ShopListScreen;
