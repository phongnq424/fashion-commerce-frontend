import { useLanguage } from '../../../hooks/useLanguage';
import { formatPrice } from '../../../utils/format';
import { shippingAmounts } from '../../../utils/shipping';

export default function ShippingFeeBreakdown({ order, feeMinor }) {
  const { t, language } = useLanguage();
  const amounts = shippingAmounts(order, feeMinor);
  return (
    <div className="seller-shipping-fees" aria-live="polite">
      <dl className="info-list">
        {['buyerPaidMinor', 'carrierFeeMinor', 'sellerExtraMinor'].map(key => (
          <div key={key} className="info-list__row">
            <dt>{t(`seller.orders.panel.${key}`)}</dt>
            <dd>{amounts[key] == null ? '—' : formatPrice(amounts[key], language)}</dd>
          </div>
        ))}
      </dl>
      <p className="field__hint">{t('seller.orders.panel.shippingDifferenceNote')}</p>
    </div>
  );
}
