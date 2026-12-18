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
import RegistrationNotice from '../components/RegistrationNotice';

/**
 * /seller/shops — Các shop của tôi (GET /shops/mine): shop tôi làm chủ + shop tôi là nhân viên.
 * Bấm "Vào shop" -> chọn shop đó cho cả Seller Center.
 */
function ShopListScreen() {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { shops, shopId, selectShop, refreshShops, registrationState } = useSeller();
  const canRegister = ['available', 'draft', 'pending'].includes(registrationState);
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
      actions={
        canRegister && (
          <Button as={Link} to={registrationState === 'pending' ? '/seller/register/status' : '/seller/register'}>
            <Icon name="plus" size={18} />
            {t(registrationState === 'draft' ? 'seller.welcome.continue' : registrationState === 'pending' ? 'seller.noShop.viewStatus' : 'seller.shops.register')}
          </Button>
        )
      }
    >
      {['blocked', 'unavailable'].includes(registrationState) && <RegistrationNotice action={false} />}
      {shops.length === 0 && !['blocked', 'unavailable'].includes(registrationState) ? (
        <div className="account-card">
          <EmptyState
            icon="store"
            title={t('seller.noShop.title')}
            text={t('seller.noShop.text')}
            action={<Button as={Link} to="/seller">{registrationState === 'draft' ? t('seller.welcome.continue') : t('seller.noShop.start')}</Button>}
          />
        </div>
      ) : (
        <ul className="shop-cards">
          {shops.map((shop) => {
            const active = shop.status === 'ACTIVE';
            const current = active && shop.id === shopId;
            return (
              <li key={shop.id} className={`account-card shop-card ${current ? 'shop-card--current' : ''} ${active ? '' : 'shop-card--inactive'}`}>
                <div className="shop-card__head">
                  <ShopAvatar shop={shop} size={52} />
                  <div className="shop-card__title">
                    <p className="shop-card__name" title={shop.name}>{shop.name}</p>
                    <div className="shop-card__sub">
                      <StatusBadge tone={statusTone(shop.status)}>{t(`seller.shopStatus.${shop.status}`)}</StatusBadge>
                      <span className="cell-sub shop-card__slug">/{shop.slug}</span>
                    </div>
                  </div>
                </div>

                <dl className="shop-card__meta">
                  <div>
                    <dt><Icon name="user" size={14} />{t('seller.shops.role')}</dt>
                    <dd>
                      {shop.myRoles.map((role) => (
                        <span key={role} className={`role-chip ${role === 'SHOP_OWNER' ? 'role-chip--owner' : ''}`}>
                          {t(`seller.roles.${role}`)}
                        </span>
                      ))}
                    </dd>
                  </div>
                  {shop.activatedAt && (
                    <div>
                      <dt><Icon name="calendar" size={14} />{t('seller.shops.openedOn')}</dt>
                      <dd>{formatDateTime(shop.activatedAt, language)}</dd>
                    </div>
                  )}
                </dl>

                <div className="shop-card__actions">
                  {active ? (
                    <Button
                      variant={current ? 'outline' : 'primary'}
                      fullWidth
                      disabled={current}
                      onClick={() => {
                        selectShop(shop.id);
                        navigate('/seller');
                      }}
                    >
                      {current ? <><Icon name="check" size={16} /> {t('seller.shops.current')}</> : <>{t('seller.shops.enter')} <Icon name="arrowRight" size={16} /></>}
                    </Button>
                  ) : (
                    <p className="shop-card__notice">
                      <Icon name="lock" size={16} />
                      <span>{t(`seller.shops.inactive.${shop.status}`, { defaultValue: t('seller.shops.inactive.CLOSED') })}</span>
                    </p>
                  )}
                  {shop.myRoles.includes('SHOP_STAFF') && (
                    <Button variant="ghost" fullWidth className="btn--danger-outline shop-card__leave" onClick={() => setLeaving(shop)}>
                      <Icon name="logout" size={16} /> {t('seller.staff.leave')}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {/* Đã là chủ shop -> giải thích vì sao không có nút đăng ký (BE: mỗi tài khoản chỉ được duyệt mở 1 shop) */}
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
