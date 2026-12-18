import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import Logo from '../../../components/layout/Logo';
import ThemeSwitcher from '../../../components/ThemeSwitcher/ThemeSwitcher';
import { SellerProvider } from '../../../contexts/SellerProvider';
import { useAuth } from '../../../hooks/useAuth';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { getShopOrders } from '../../../services/seller/sellerOrderService';
import { getShopReturns } from '../../../services/seller/sellerReturnService';
import { getShopReviews } from '../../../services/seller/sellerReviewService';
import SellerNotificationBell from './SellerNotificationBell';
import '../../account/AccountScreens.css';
import '../SellerScreens.css';

// Menu bên trái. Thêm mục: thêm 1 dòng + chữ trong i18n (seller.nav.<id>). badge: số việc cần làm.
// roles: vai trò trong shop được thấy mục này (theo bảng role_permissions của Backend). Chủ shop (SHOP_OWNER)
//   luôn thấy hết; không ghi roles = ai cũng thấy. Đây chỉ là ẩn menu cho gọn — Backend vẫn tự chặn (403)
//   nếu nhân viên gõ thẳng đường dẫn, và màn hình sẽ báo "không có quyền".
const NAV_GROUPS = [
  { id: 'overview', items: [{ id: 'dashboard', to: '/seller', icon: 'home', end: true }] },
  {
    id: 'orders',
    items: [
      { id: 'orders', to: '/seller/orders', icon: 'receipt', badge: 'pendingOrders', roles: ['SHOP_STAFF'] },
      { id: 'returns', to: '/seller/returns', icon: 'refresh', badge: 'requestedReturns', roles: ['SHOP_STAFF'] },
      { id: 'cod', to: '/seller/cod', icon: 'card', roles: ['SHOP_STAFF'] },
    ],
  },
  {
    id: 'products',
    items: [
      { id: 'products', to: '/seller/products', icon: 'hanger', end: true, roles: ['SHOP_STAFF'] },
      { id: 'newProduct', to: '/seller/products/new', icon: 'plus', roles: ['SHOP_STAFF'] },
      { id: 'inventory', to: '/seller/inventory', icon: 'package', roles: ['SHOP_STAFF'] },
    ],
  },
  {
    id: 'marketing',
    items: [
      { id: 'vouchers', to: '/seller/vouchers', icon: 'ticket', roles: ['SHOP_STAFF'] },
      { id: 'reviews', to: '/seller/reviews', icon: 'star', badge: 'unrepliedReviews', roles: ['SHOP_STAFF'] },
    ],
  },
  {
    id: 'finance',
    items: [
      { id: 'finance', to: '/seller/finance', icon: 'card', roles: [] },
      { id: 'reports', to: '/seller/reports', icon: 'receipt', roles: [] },
    ],
  },
  {
    id: 'shop',
    items: [
      { id: 'profile', to: '/seller/profile', icon: 'store' },
      { id: 'settings', to: '/seller/settings', icon: 'settings', roles: [] },
      { id: 'staff', to: '/seller/staff', icon: 'user', roles: [] },
      { id: 'ownership', to: '/seller/ownership', icon: 'shield', roles: [] },
    ],
  },
  {
    id: 'account',
    items: [
      { id: 'invitations', to: '/seller/invitations', icon: 'mail' },
      { id: 'shops', to: '/seller/shops', icon: 'grid' },
    ],
  },
];

function ShopAvatar({ shop, size = 32 }) {
  return (
    <span className="seller-avatar" style={{ width: size, height: size }} aria-hidden="true">
      {shop?.logoUrl ? <img src={shop.logoUrl} alt="" /> : (shop?.name ?? '?').charAt(0).toUpperCase()}
    </span>
  );
}

export { ShopAvatar };

// Nút chọn shop trên thanh trên cùng
function ShopSwitcher() {
  const { t } = useLanguage();
  const { shops, shop, selectShop } = useSeller();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!shop) return null;

  return (
    <div className="shop-switcher" ref={ref}>
      <button type="button" className="shop-switcher__btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ShopAvatar shop={shop} />
        <span className="shop-switcher__text">
          <span className="shop-switcher__name">{shop.name}</span>
          <span className="shop-switcher__role">{t(`seller.roles.${shop.myRoles[0] ?? 'SHOP_OWNER'}`)}</span>
        </span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="shop-switcher__menu">
          <p className="shop-switcher__label">{t('seller.switcher.label')}</p>
          <ul role="listbox" aria-label={t('seller.switcher.label')}>
            {shops.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={item.id === shop.id}
                  disabled={item.status !== 'ACTIVE'}
                  className="shop-switcher__item"
                  onClick={() => {
                    selectShop(item.id);
                    setOpen(false);
                  }}
                >
                  <ShopAvatar shop={item} size={28} />
                  <span className="shop-switcher__text">
                    <span className="shop-switcher__name">{item.name}</span>
                    <span className="shop-switcher__role">{t(`seller.roles.${item.myRoles[0] ?? 'SHOP_OWNER'}`)}</span>
                  </span>
                  {item.id === shop.id && <Icon name="check" size={16} />}
                </button>
              </li>
            ))}
          </ul>
          <Link to="/seller/shops" className="shop-switcher__footer" onClick={() => setOpen(false)}>
            <Icon name="grid" size={16} />
            {t('seller.switcher.manage')}
          </Link>
        </div>
      )}
    </div>
  );
}

// Mục menu có hiện với vai trò của tôi trong shop đang chọn không
const NAV_PERMISSIONS = {
  orders: 'shop.orders.read', returns: 'shop.returns.respond', cod: 'shop.cod.read',
  products: 'shop.product.read', newProduct: 'shop.product.create', inventory: 'shop.inventory.read',
  vouchers: 'shop.voucher.manage', reviews: 'shop.reviews.reply', finance: 'shop.sales.read', reports: 'shop.sales.read',
  profile: 'shop.profile.read', settings: 'shop.settings.manage', staff: 'shop.staff.read',
};
function canSee(item, permissions, isOwner) {
  if (item.id === 'ownership') return isOwner;
  if (item.id === 'returns') return permissions.includes('shop.returns.respond') || permissions.includes('shop.refunds.manage');
  return !NAV_PERMISSIONS[item.id] || permissions.includes(NAV_PERMISSIONS[item.id]);
}

function SellerShell() {
  const { t } = useLanguage();
  const { user, isAuthLoading, openAuth, logout } = useAuth();
  const { shopId, status, permissions = [], isOwner } = useSeller();
  const navGroups = NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => canSee(item, permissions, isOwner)) })).filter(
    (group) => group.items.length > 0,
  );
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [badges, setBadges] = useState({});

  // Đóng menu (mobile) khi đổi trang
  useEffect(() => setMenuOpen(false), [pathname]);

  // Số việc cần làm trên menu: đơn chờ xác nhận, trả hàng chờ duyệt, đánh giá chưa trả lời
  useEffect(() => {
    if (!shopId) {
      setBadges({});
      return;
    }
    let active = true;
    // Từng API riêng: nhân viên không có quyền xem trả hàng (403) vẫn thấy số đơn chờ xác nhận
    Promise.allSettled([getShopOrders(shopId, { status: 'PENDING_CONFIRMATION' }), getShopReturns(shopId), getShopReviews(shopId)]).then(([orders, returns, reviews]) => {
      if (!active) return;
      setBadges({
        pendingOrders: orders.status === 'fulfilled' ? orders.value.items.length : 0,
        requestedReturns: returns.status === 'fulfilled' ? returns.value.items.filter((r) => r.status === 'REQUESTED').length : 0,
        unrepliedReviews: reviews.status === 'fulfilled' ? reviews.value.items.filter((r) => !r.sellerReply).length : 0,
      });
    });
    return () => {
      active = false;
    };
  }, [shopId, pathname]);

  return (
    <div className="seller">
      <header className="seller-top">
        <button
          type="button"
          className="icon-btn seller-top__menu"
          aria-label={t('seller.openMenu')}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} />
        </button>
        {/* Dùng lại đúng logo của site (components/layout/Logo) để giữ nguyên font chữ thương hiệu */}
        <div className="seller-top__brand">
          <Logo />
          <Link to="/seller" className="seller-top__tag">
            {t('seller.brandTag')}
          </Link>
        </div>
        <div className="seller-top__right">
          <ThemeSwitcher />
          {user && <SellerNotificationBell />}
          {user && <ShopSwitcher />}
          <Link to="/" className="seller-top__link">
            <Icon name="bag" size={18} />
            <span>{t('seller.backToStore')}</span>
          </Link>
          {user && (
            <button type="button" className="seller-top__link" onClick={logout}>
              <Icon name="logout" size={18} />
              <span>{t('auth.logout')}</span>
            </button>
          )}
        </div>
      </header>

      {!user ? (
        <main className="seller-guest" id="main-content">
          <div className="account-card">
            {isAuthLoading ? (
              <p role="status">{t('common.loading')}</p>
            ) : (
              <EmptyState
                icon="store"
                title={t('seller.guestTitle')}
                text={t('seller.guestText')}
                action={<Button onClick={() => openAuth('login')}>{t('account.loginNow')}</Button>}
              />
            )}
          </div>
        </main>
      ) : (
        <div className="seller-body">
          {menuOpen && <button type="button" className="seller-backdrop" aria-label={t('common.close')} onClick={() => setMenuOpen(false)} />}
          <aside className={`seller-side ${menuOpen ? 'seller-side--open' : ''}`} aria-label={t('seller.menuLabel')}>
            <nav>
              {navGroups.map((group) => (
                <div key={group.id} className="seller-side__group">
                  <p className="seller-side__title">{t(`seller.navGroups.${group.id}`)}</p>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <NavLink
                          to={item.to}
                          end={item.end}
                          className={({ isActive }) => `seller-side__link ${isActive ? 'seller-side__link--active' : ''}`}
                        >
                          <Icon name={item.icon} size={18} />
                          <span>{t(`seller.nav.${item.id}`)}</span>
                          {item.badge && badges[item.badge] > 0 && <span className="seller-side__badge">{badges[item.badge]}</span>}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </aside>
          <main className="seller-main" id="main-content" tabIndex={-1}>
            {status === 'loading' ? <div className="account-skeleton" /> : status === 'error' ? (
              <div className="account-card"><EmptyState tone="error" title={t('account.loadError')}
                text={t('seller.registration.UNAVAILABLE.text')}
                action={<Button onClick={() => window.location.reload()}>{t('common.retry')}</Button>} /></div>
            ) : <Outlet />}
          </main>
        </div>
      )}
    </div>
  );
}

/**
 * KHU VỰC NGƯỜI BÁN (/seller/...) — bố cục riêng, không dùng Header / Footer của trang mua sắm:
 *   [☰ TrendyLab Kênh Người Bán            (Shop ▾)  Về trang mua sắm  Đăng xuất]
 *   [Menu nhóm: Tổng quan / Đơn hàng / Sản phẩm / Khách hàng / Shop / Tài khoản | Nội dung trang]
 * Mobile: menu trái thành ngăn trượt (nút ☰).
 */
function SellerLayout() {
  const { user } = useAuth();
  return (
    <SellerProvider key={user?.id ?? 'guest'}>
      <SellerShell />
    </SellerProvider>
  );
}

export default SellerLayout;
