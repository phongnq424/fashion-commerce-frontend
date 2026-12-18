import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import Textarea from '../../../components/common/Textarea';
import { useAuth } from '../../../hooks/useAuth';
import { useLanguage } from '../../../hooks/useLanguage';
import { getMyOrder } from '../../../services/myOrderService';
import { createReturn, RETURN_REASONS, uploadReturnEvidence } from '../../../services/returnService';
import { formatPrice } from '../../../utils/format';
import { formatOptions } from '../../../utils/status';
import AccountLayout from '../components/AccountLayout';
import ImageUploadField from '../../../components/ImageUploadField/ImageUploadField';
import BankAccountForm from '../../../components/BankAccountForm/BankAccountForm';
import { getMyBankAccount, saveMyBankAccount } from '../../../services/bankAccountService';

const ERROR_KEYS = {
  RETURN_NOT_ELIGIBLE: 'returns.errors.notEligible',
  RETURN_ITEM_INVALID: 'returns.errors.itemInvalid',
  RETURN_QUANTITY_EXCEEDED: 'returns.errors.quantity',
  RETURN_REFUND_ACCOUNT_REQUIRED: 'bank.buyer.required',
};

/**
 * /account/returns/new?orderId=...&shopOrderId=...[&orderItemId=...] — Tạo yêu cầu trả hàng / hoàn tiền.
 * Bố cục 3 bước trên 1 trang (kiểu form của các sàn):
 *   1. Sản phẩm trả — HỆ THỐNG TỰ CHỌN (khách không tick / không đổi số lượng):
 *        có orderItemId -> đúng dòng đó; không có -> mọi sản phẩm (trừ quà tặng) của đơn shop, đủ số lượng đã mua
 *   2. Lý do  3. Mô tả + ảnh minh chứng chọn từ máy (components/ImageUploadField)
 * Cột phải: tóm tắt số tiền hoàn dự kiến + nút Gửi.
 * POST /returns { shopOrderId, reasonCode, description, evidenceKeys, items[{ orderItemId, quantity }] }
 */
function ReturnRequestScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get('orderId');
  const shopOrderId = searchParams.get('shopOrderId');
  const orderItemId = searchParams.get('orderItemId');

  const [shopOrder, setShopOrder] = useState(null);
  const [status, setStatus] = useState('loading');
  const [reasonCode, setReasonCode] = useState('');
  const [description, setDescription] = useState('');
  const [evidence, setEvidence] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [bankAccount, setBankAccount] = useState(null); // tài khoản nhận hoàn tiền (chỉ đơn COD)

  useEffect(() => {
    if (!user || !orderId) {
      if (!orderId) setStatus('notFound');
      return;
    }
    let active = true;
    getMyOrder(orderId)
      .then(async (order) => {
        if (!active) return;
        const found = order.shops?.find((shop) => shop.id === shopOrderId);
        // Đơn COD hoàn tiền bằng chuyển khoản -> cần tài khoản nhận hoàn tiền của người mua
        const account = found && ['COD', 'VIETQR'].includes(order.paymentMethod) ? await getMyBankAccount() : null;
        if (!active) return;
        setBankAccount(account);
        setShopOrder(found ? { ...found, orderNumber: order.orderNumber, orderId: order.id, paymentMethod: order.paymentMethod } : null);
        setStatus(found ? 'success' : 'notFound');
      })
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
    };
  }, [user, orderId, shopOrderId]);

  // Sản phẩm trả do hệ thống tự chọn: trả đủ số lượng đã mua, không tính quà tặng kèm
  const selected = useMemo(() => {
    const items = (shopOrder?.items ?? []).filter((item) => !item.isGift && item.quantity > 0);
    const one = orderItemId ? items.filter((item) => item.id === orderItemId) : [];
    return one.length ? one : items;
  }, [shopOrder, orderItemId]);
  const returnQuantity = selected.reduce((sum, item) => sum + item.quantity, 0);
  const bankRefund = ['COD', 'VIETQR'].includes(shopOrder?.paymentMethod);
  const needsBankAccount = bankRefund && (!bankAccount || bankAccount.status === 'REJECTED');
  const saveBankAccount = async (value) => {
    setBankAccount(await saveMyBankAccount(value));
    setError('');
  };
  const refundEstimate = selected.reduce((sum, item) => sum + item.lineTotalMinor, 0);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (selected.length === 0) return setError(t('returns.errors.noItem'));
    if (!reasonCode) return setError(t('returns.errors.noReason'));
    if (reasonCode === 'OTHER' && !description.trim()) return setError(t('returns.errors.noDescription'));
    if (uploading) return setError(t('returns.uploading'));
    if (needsBankAccount) return setError(t('bank.buyer.required'));
    setError('');
    setSubmitting(true);
    try {
      const created = await createReturn({
        shopOrderId,
        reasonCode,
        description,
        evidenceKeys: evidence,
        items: selected.map((item) => ({ orderItemId: item.id, quantity: item.quantity })),
      });
      onNotify?.('success', t('returns.created'));
      navigate(`/account/returns/${created.id}`, { replace: true });
    } catch (apiError) {
      console.error(apiError);
      setError(t(ERROR_KEYS[apiError?.code] ?? 'account.actionError'));
    } finally {
      setSubmitting(false);
    }
  };

  const crumbs = [{ label: t('returns.title'), to: '/account/returns' }, { label: t('returns.newTitle') }];

  return (
    <AccountLayout title={t('returns.newTitle')} subtitle={t('returns.newSubtitle')} breadcrumb={crumbs}>
      {status === 'loading' && <div className="account-skeleton" />}
      {(status === 'error' || status === 'notFound') && (
        <div className="account-card">
          <EmptyState
            tone={status === 'error' ? 'error' : 'default'}
            icon={status === 'error' ? 'alert' : 'package'}
            title={status === 'error' ? t('account.loadError') : t('returns.orderNotFound')}
            action={<Button as={Link} to="/account/orders" variant="outline">{t('orderDetail.backToList')}</Button>}
          />
        </div>
      )}

      {/* Vào thẳng bằng link nhưng đơn đã hết hạn / đã xác nhận nhận hàng / đã trả hết */}
      {status === 'success' && shopOrder.returnable === false && (
        <div className="account-card">
          <EmptyState
            icon="clock"
            title={t('returnDeadline.closed')}
            text={t('returnDeadline.notReturnable')}
            action={<Button as={Link} to={`/account/orders/${orderId}`} variant="outline">{t('orderDetail.backToList')}</Button>}
          />
        </div>
      )}

      {status === 'success' && shopOrder.returnable !== false && (
        <form className="return-form" onSubmit={handleSubmit} noValidate>
          <div className="return-form__main">
            <section className="account-card">
              <h2 className="account-card__title return-form__step">
                <span className="return-form__num">1</span>
                {t('returns.stepItems')}
              </h2>
              <p className="account-muted return-form__ref">
                {t('orders.orderNumber', { number: shopOrder.orderNumber })} ·{' '}
                {t('orderDetail.shopOrder', { number: shopOrder.shopOrderNumber })}
              </p>
              <p className="return-items__auto">
                <Icon name="info" size={16} />
                {t('returns.itemsAuto')}
              </p>
              <ul className="order-items return-items">
                {selected.map((item) => (
                  <li key={item.id} className="order-item return-items__on">
                    {/* Dấu tick cố định: hệ thống đã chọn, khách không bỏ chọn được */}
                    <span className="return-items__mark" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                    <span className="item-thumb" aria-hidden="true">
                      {item.imageUrl ? <img src={item.imageUrl} alt="" /> : <Icon name="hanger" size={26} />}
                    </span>
                    <div className="order-item__info">
                      <p className="order-item__name">{item.productName}</p>
                      {formatOptions(item.options) && <p className="account-muted">{formatOptions(item.options)}</p>}
                      <p className="account-muted">
                        {formatPrice(item.unitPriceMinor, language)} · {t('returns.purchased', { count: item.quantity })}
                      </p>
                    </div>
                    <span className="return-items__qty">{t('returns.returnAll', { count: item.quantity })}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="account-card">
              <fieldset className="radio-list">
                <legend className="account-card__title return-form__step">
                  <span className="return-form__num">2</span>
                  {t('returns.stepReason')}
                </legend>
                <div className="return-reasons">
                  {RETURN_REASONS.map((code) => (
                    <label key={code} className="radio-list__item">
                      <input type="radio" name="return-reason" checked={reasonCode === code} onChange={() => setReasonCode(code)} />
                      <span>{t(`returns.reasons.${code}`)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </section>

            <section className="account-card return-form__details">
              <h2 className="account-card__title return-form__step">
                <span className="return-form__num">3</span>
                {t('returns.stepDetails')}
              </h2>
              <Textarea
                label={t('returns.description')}
                value={description}
                maxLength={5000}
                rows={4}
                placeholder={t('returns.descriptionPlaceholder')}
                onChange={(event) => setDescription(event.target.value)}
              />
              <ImageUploadField
                label={t('returns.evidence')}
                value={evidence}
                onChange={setEvidence}
                max={8}
                onBusyChange={setUploading}
                upload={(file) => uploadReturnEvidence(shopOrderId, file)}
              />
            </section>

            {bankRefund && (
              <section className="account-card">
                <h2 className="account-card__title return-form__step">
                  <span className="return-form__num">4</span>
                  {t('bank.buyer.title')}
                </h2>
                <p className="account-muted">{t('bank.buyer.hint')}</p>
                <BankAccountForm account={bankAccount} onSave={saveBankAccount} />
              </section>
            )}
          </div>

          <aside className="return-form__side">
            <div className="account-card">
              <h2 className="account-card__title">
                <Icon name="receipt" size={18} />
                {t('returns.summary')}
              </h2>
              <dl className="order-sum">
                <div>
                  <dt>{t('returns.selectedItems')}</dt>
                  <dd>{returnQuantity}</dd>
                </div>
                <div className="order-sum__total">
                  <dt>{t('returns.refundEstimate')}</dt>
                  <dd>{formatPrice(refundEstimate, language)}</dd>
                </div>
              </dl>
              <p className="account-muted return-form__hint">{t('returns.estimateNote')}</p>
              {error && (
                <p className="field__error return-form__error" role="alert">
                  <Icon name="alert" size={16} />
                  {error}
                </p>
              )}
              <Button type="submit" fullWidth disabled={submitting || uploading || selected.length === 0 || needsBankAccount}>
                {submitting ? t('common.saving') : uploading ? t('imageUpload.uploading') : t('returns.submit')}
              </Button>
              <Button as={Link} to={`/account/orders/${orderId}`} variant="ghost" fullWidth>
                {t('common.cancel')}
              </Button>
            </div>
          </aside>
        </form>
      )}
    </AccountLayout>
  );
}

export default ReturnRequestScreen;
