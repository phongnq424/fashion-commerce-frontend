import { useCallback, useEffect, useMemo, useState } from 'react';
import { SellerContext } from './SellerContext';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { useAuth } from '../hooks/useAuth';
import { getMyOnboarding, getRegistrationEligibility } from '../services/seller/onboardingService';
import { sellerRegistrationState } from '../utils/sellerRegistration';
import { getMyShops } from '../services/seller/shopService';
import { fetchAllSlices } from '../services/seller/constants';
import { useLocation } from 'react-router-dom';

const readSaved = () => {
  try {
    return localStorage.getItem(STORAGE_KEYS.sellerShop);
  } catch {
    return null;
  }
};

/**
 * Trạng thái dùng chung của Seller Center:
 *   shops        danh sách shop tôi có quyền vào (GET /shops/mine), đã bỏ shop DRAFT của hồ sơ đăng ký chưa duyệt
 *   shop/shopId  shop đang chọn (nhớ trên trình duyệt)
 *   onboarding   hồ sơ đăng ký bán hàng của tôi (GET /seller/onboarding/me) — null nếu chưa đăng ký
 *   status       'loading' | 'ready' | 'error'
 *   selectShop(id), refreshShops(), refreshOnboarding()
 */
export function SellerProvider({ children }) {
  const { user } = useAuth();
  const { search } = useLocation();
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState(readSaved);
  const [onboarding, setOnboarding] = useState(null);
  const [registration, setRegistration] = useState(null);
  const [status, setStatus] = useState('loading');

  const refreshShops = useCallback(async () => {
    const page = await fetchAllSlices(getMyShops);
    // Shop DRAFT = shop tạm do hồ sơ đăng ký bán hàng tạo ra (BE tạo kèm vai trò chủ shop ngay từ bước 1),
    // chỉ thành ACTIVE khi quản trị viên duyệt. BE chặn mọi quyền trên shop chưa ACTIVE (403), nên shop nháp
    // KHÔNG được coi là shop để vào Kênh Người Bán -> người dùng thấy màn "Tiếp tục đăng ký" thay vì menu shop trống.
    const usable = page.items.filter((item) => item.status !== 'DRAFT');
    setShops(usable);
    const active = usable.filter(item => item.status === 'ACTIVE');
    setShopId((current) => (active.some((item) => item.id === current) ? current : active[0]?.id ?? null));
    return usable;
  }, []);

  const refreshOnboarding = useCallback(async () => {
    const [row, eligibility] = await Promise.all([getMyOnboarding(), getRegistrationEligibility()]);
    setOnboarding(row);
    setRegistration(eligibility);
    return row;
  }, []);

  useEffect(() => {
    if (!user) {
      setShops([]);
      setOnboarding(null);
      setRegistration(null);
      setStatus('ready');
      return;
    }
    let active = true;
    setStatus('loading');
    Promise.all([refreshShops(), refreshOnboarding()])
      .then(() => active && setStatus('ready'))
      .catch((error) => {
        console.error(error);
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [user, refreshShops, refreshOnboarding]);

  useEffect(() => {
    try {
      if (shopId) localStorage.setItem(STORAGE_KEYS.sellerShop, shopId);
    } catch {
      /* bỏ qua */
    }
  }, [shopId]);

  useEffect(() => {
    const requestedShopId = new URLSearchParams(search).get('shopId');
    if (requestedShopId && shops.some((item) => item.id === requestedShopId && item.status === 'ACTIVE')) setShopId(requestedShopId);
  }, [search, shops]);

  const shop = shops.find((item) => item.id === shopId && item.status === 'ACTIVE') ?? null;
  const registrationState = sellerRegistrationState(registration, onboarding);
  const permissions = shop?.myPermissions ?? [];
  const can = useCallback((permission) => (shop?.myPermissions ?? []).includes(permission), [shop]);
  const roles = shop?.myRoles ?? [];
  const value = useMemo(
    () => ({
      shops,
      shop,
      shopId: shop?.id ?? null,
      roles,
      permissions,
      can,
      isOwner: roles.includes('SHOP_OWNER'),
      onboarding,
      registration,
      registrationState,
      status,
      selectShop: setShopId,
      refreshShops,
      refreshOnboarding,
    }),
    [shops, shop, roles, permissions, can, onboarding, registration, registrationState, status, refreshShops, refreshOnboarding],
  );

  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
}
