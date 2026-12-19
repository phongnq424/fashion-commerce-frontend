import Button from '../../../../components/common/Button';
import Dialog from '../../../../components/common/Dialog';
import Icon from '../../../../components/common/Icon';
import { useLanguage } from '../../../../hooks/useLanguage';
import './ConfirmReceivedDialog.css';

export default function ConfirmReceivedDialog({ shop, busy, onClose, onConfirm }) {
  const { t } = useLanguage();

  return (
    <Dialog
      open={shop !== null}
      onClose={busy ? undefined : onClose}
      className="receipt-confirm"
      size="sm"
      title={t('orderDetail.confirmReceivedTitle')}
      description={t('orderDetail.confirmReceivedIntro')}
      icon={
        <span className="receipt-confirm__illustration">
          <Icon name="package" size={30} />
          <span className="receipt-confirm__check"><Icon name="check" size={13} /></span>
        </span>
      }
      footer={
        <>
          <Button variant="outline" className="receipt-confirm__back" disabled={busy} onClick={onClose}>
            {t('orderDetail.confirmReceivedBack')}
          </Button>
          <Button disabled={busy} onClick={onConfirm}>
            <Icon name="check" size={17} />
            {busy ? t('common.saving') : t('orderDetail.confirmReceivedSubmit')}
          </Button>
        </>
      }
    >
      <div className="receipt-confirm__order">
        <span>{t('orderDetail.confirmReceivedOrder')}</span>
        <strong>{shop?.shopOrderNumber}</strong>
      </div>
      <div className="receipt-confirm__warning">
        <Icon name="alert" size={20} />
        <div>
          <strong>{t('orderDetail.confirmReceivedWarningTitle')}</strong>
          <p>{t('orderDetail.confirmReceivedWarning')}</p>
        </div>
      </div>
    </Dialog>
  );
}
