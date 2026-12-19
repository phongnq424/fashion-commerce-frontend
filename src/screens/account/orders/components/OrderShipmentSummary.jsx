import Icon from '../../../../components/common/Icon';
import { useLanguage } from '../../../../hooks/useLanguage';
import { formatDateTime } from '../../../../utils/status';

export default function OrderShipmentSummary({ shipment }) {
  const { t, language } = useLanguage();
  if (!shipment) return null;

  return (
    <div className="shop-order__shipment">
      <span className="shop-order__shipment-icon"><Icon name="truck" size={20} /></span>
      <div className="shop-order__shipment-body">
        <p className="shop-order__shipment-carrier">{shipment.carrierCode}</p>
        {shipment.trackingNumber && (
          <p className="shop-order__shipment-tracking">
            <span>{t('returns.trackingNumber')}</span>
            <span className="shop-order__shipment-code">{shipment.trackingNumber}</span>
          </p>
        )}
        {shipment.estimatedDeliveryAt && (
          <p className="shop-order__shipment-eta">
            {t('delivery.label')}: <span>{formatDateTime(shipment.estimatedDeliveryAt, language)}</span>
          </p>
        )}
      </div>
    </div>
  );
}
