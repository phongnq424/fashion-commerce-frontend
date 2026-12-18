import { Link } from 'react-router-dom';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import RegistrationNotice from './RegistrationNotice';

/**
 * Bọc các trang cần có shop (sản phẩm, đơn hàng...). Chưa có shop nào -> mời đăng ký bán hàng.
 * children: hàm (shopId) => nội dung, hoặc nội dung thường.
 */
function RequireShop({ children }) {
  const { t } = useLanguage();
  const { shopId, onboarding, registrationState } = useSeller();

  if (!shopId) {
    if (['blocked', 'unavailable'].includes(registrationState)) return <RegistrationNotice />;
    const pending = onboarding?.status === 'PENDING_REVIEW';
    return (
      <div className="account-card">
        <EmptyState
          icon="store"
          title={pending ? t('seller.noShop.pendingTitle') : t('seller.noShop.title')}
          text={pending ? t('seller.noShop.pendingText') : t('seller.noShop.text')}
          action={
            <Button as={Link} to={pending ? '/seller/register/status' : '/seller'}>
              {pending ? t('seller.noShop.viewStatus') : ['DRAFT', 'REJECTED'].includes(onboarding?.status) ? t('seller.welcome.continue') : t('seller.noShop.start')}
            </Button>
          }
        />
      </div>
    );
  }
  return typeof children === 'function' ? children(shopId) : children;
}

export default RequireShop;
