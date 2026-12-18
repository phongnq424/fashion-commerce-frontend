import { Link } from 'react-router-dom';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';

export default function RegistrationNotice({ action = true }) {
  const { t } = useLanguage();
  const { registration, registrationState } = useSeller();
  const reason = registrationState === 'unavailable' ? 'UNAVAILABLE' : registration?.reason;
  if (!action) return <p className="seller-note"><Icon name="info" size={18} /><span>
    <strong>{t(`seller.registration.${reason}.title`)}</strong> — {t(`seller.registration.${reason}.text`)}
  </span></p>;
  return <div className="account-card">
    <EmptyState icon="store" title={t(`seller.registration.${reason}.title`)}
      text={t(`seller.registration.${reason}.text`, { shop: registration?.ownedShopName ?? '' })}
      action={action && <Button as={Link} to="/seller/shops" variant="outline">{t('seller.nav.shops')}</Button>} />
  </div>;
}
