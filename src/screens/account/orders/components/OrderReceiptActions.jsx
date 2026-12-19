import { Link } from 'react-router-dom';
import Button from '../../../../components/common/Button';
import Icon from '../../../../components/common/Icon';
import { useLanguage } from '../../../../hooks/useLanguage';
import { isReceiptConfirmable } from '../../../../services/myOrderService';

export default function OrderReceiptActions({ shop, busy, onReceive }) {
  const { t } = useLanguage();
  if (shop.activeReturn) {
    return (
      <div className="shop-order__return-notice" role="status">
        <Icon name="refresh" size={20} />
        <div className="shop-order__return-copy">
          <strong>{t('orderDetail.returnInProgressTitle')}</strong>
          <span>{t(`returnStatus.${shop.activeReturn.status}`)} · {t('orderDetail.receiptPausedForReturn')}</span>
        </div>
        <Button as={Link} to={`/account/returns/${shop.activeReturn.id}`} variant="outline" size="sm">
          {t('orderDetail.viewReturnRequest')}
          <Icon name="chevronRight" size={15} />
        </Button>
      </div>
    );
  }
  if (isReceiptConfirmable(shop)) {
    return (
      <Button size="sm" disabled={busy} onClick={() => onReceive(shop)} title={t('orderDetail.confirmReceivedHint')}>
        <Icon name="check" size={16} />
        {t('orderDetail.confirmReceived')}
      </Button>
    );
  }
  return shop.status === 'DELIVERED'
    ? <span className="account-muted">{t('orderDetail.receiptCurrentlyUnavailable')}</span>
    : null;
}
