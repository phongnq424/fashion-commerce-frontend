import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Button from '../../../components/common/Button';
import Dialog from '../../../components/common/Dialog';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import Input from '../../../components/common/Input';
import Select from '../../../components/common/FieldSelect';
import StatusBadge from '../../../components/common/StatusBadge';
import Textarea from '../../../components/common/Textarea';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { formatAddressLine } from '../../../services/addressService';
import {
  CANCELLABLE,
  SHIPPING_MODES,
  cancelShopOrder,
  confirmShopOrder,
  getShippingModes,
  getShippingState,
  getShopDisputes,
  getShopOrder,
  markReadyToShip,
  quoteShipping,
  reportShippingDispute,
  requestShipping,
} from '../../../services/seller/sellerOrderService';
import { getShopShippingProviders } from '../../../services/seller/shopService';
import { formatPrice } from '../../../utils/format';
import { formatDateTime, formatOptions, statusTone } from '../../../utils/status';
import { parcelFromOrder } from '../../../utils/shipping';
import ShippingFeeBreakdown from './ShippingFeeBreakdown';
import RequireShop from '../components/RequireShop';
import SellerPage from '../components/SellerPage';

const STEPS = ['PENDING_CONFIRMATION', 'PROCESSING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED', 'COMPLETED'];

const ERROR_KEYS = {
  ORDER_PAYMENT_REQUIRED: 'vietqr.paymentRequired',
  SHOP_ORDER_NOT_CONFIRMABLE: 'seller.orders.errors.notConfirmable',
  SHOP_ORDER_NOT_CANCELLABLE: 'seller.orders.errors.notCancellable',
  SHOP_ORDER_NOT_READY: 'seller.orders.errors.notReady',
  SHIPPING_PROVIDER_NOT_CONFIGURED: 'seller.orders.errors.provider',
  SHIPMENT_ALREADY_REQUESTED: 'seller.orders.errors.alreadyRequested',
  SHIPMENT_ATTEMPTS_EXHAUSTED: 'seller.orders.errors.attempts',
  GHN_STAGING_NOT_CONFIGURED: 'seller.orders.errors.ghnNotConfigured',
  GHN_CARRIER_REQUIRED: 'seller.orders.errors.ghnCarrier',
  GHN_ADDRESS_MAPPING_REQUIRED: 'seller.orders.errors.ghnAddress',
  GHN_COD_LIMIT_EXCEEDED: 'seller.orders.errors.codLimit',
  TRACKING_NUMBER_REQUIRED: 'seller.orders.errors.tracking',
  GHN_STAGING_UNAVAILABLE: 'seller.orders.errors.unavailable',
  SHIPMENT_PLAN_MISMATCH: 'seller.orders.errors.planMismatch',
  SHIPMENT_PARCEL_LOCKED: 'seller.orders.errors.parcelLocked',
};

/** Thông báo lỗi dễ hiểu cho các mã lỗi vận chuyển (503 = hãng không phản hồi, thử lại an toàn). */
export function shippingErrorMessage(t, error) {
  if (ERROR_KEYS[error?.code]) return t(ERROR_KEYS[error.code]);
  if (error?.status === 503) return t('seller.orders.errors.unavailable');
  if (error?.status === 422 && error?.code) return t('seller.orders.errors.rejected', { code: error.code });
  return t('account.actionError');
}

const blankParcel = { mode: '', carrierCode: '', weightGram: '500', lengthCm: '20', widthCm: '15', heightCm: '10', ghnToWardIdV2: '', ghnToDistrictId: '', ghnToWardCode: '', trackingNumber: '' };
const digits = (value) => value.replace(/\D/g, '');

// Form gói hàng + báo giá + gửi yêu cầu vận chuyển (READY_TO_SHIP). Gửi lại khi UNCERTAIN giữ nguyên hình thức/hãng.
function ShippingRequestForm({ order, state, modes, providers, busy, onRun, onError, cancelBtn }) {
  const { t, language } = useLanguage();
  const pending = state && ['PENDING', 'UNCERTAIN'].includes(state.requestState);
  const firstAvailable = modes.find((m) => m.available)?.mode ?? '';
  const [form, setForm] = useState(() => ({
    ...parcelFromOrder(order, state, blankParcel),
    mode: pending ? state.providerMode : order.shippingPlan?.mode ?? firstAvailable,
    carrierCode: pending ? order.shipment?.carrierCode ?? '' : order.shippingPlan?.carrierCode ?? providers[0]?.code ?? '',
  }));
  const [quote, setQuote] = useState(() => state?.parcel && state.providerFeeMinor != null
    ? { feeMinor: state.providerFeeMinor, sandbox: state.sandbox }
    : !state?.parcel && order.shippingPlan ? { feeMinor: order.shippingPlan.feeMinor, sandbox: true } : null);
  const [quoting, setQuoting] = useState(false);

  useEffect(() => {
    setForm((f) => ({ ...f, mode: f.mode || firstAvailable, carrierCode: f.carrierCode || providers[0]?.code || '' }));
  }, [firstAvailable, providers]);

  const set = (patch) => {
    setQuote(null);
    setForm((f) => {
      const next = { ...f, ...patch };
      // GHN Staging chỉ đi với hãng GHN: tự chọn nếu shop đã bật.
      if (patch.mode === 'GHN_STAGING') {
        const ghn = providers.find((p) => p.code?.toUpperCase() === 'GHN');
        if (ghn) next.carrierCode = ghn.code;
      }
      return next;
    });
  };

  const ghn = form.mode === 'GHN_STAGING';
  const manual = form.mode === 'MANUAL';
  const parcelOk = ['weightGram', 'lengthCm', 'widthCm', 'heightCm'].every((k) => Number.isInteger(Number(form[k])) && Number(form[k]) > 0 && Number(form[k]) <= (k === 'weightGram' ? 50000 : 200));
  const ghnOk = !ghn || form.ghnToWardIdV2 || (form.ghnToDistrictId && form.ghnToWardCode.trim());
  const valid = form.mode && form.carrierCode && parcelOk && ghnOk && (!manual || form.trackingNumber.trim());
  const modeOptions = modes.map((m) => ({
    id: m.mode,
    name: `${t(`seller.orders.panel.modes.${m.mode}`)}${m.sandbox ? ` · ${t('seller.orders.panel.sandboxTag')}` : ''}${m.available ? '' : ` (${t('seller.orders.panel.notConfigured')})`}`,
  }));
  const selectedMode = modes.find((m) => m.mode === form.mode);

  const runQuote = async () => {
    setQuoting(true);
    try {
      setQuote(await quoteShipping(order.shopId, order.id, form));
    } catch (error) {
      console.error(error);
      onError(shippingErrorMessage(t, error));
    } finally {
      setQuoting(false);
    }
  };

  return (
    <>
      {state?.requestState === 'UNCERTAIN' && (
        <p className="seller-note seller-note--warning" role="status">
          <Icon name="alert" size={18} />
          <span>
            <strong>{t('seller.orders.panel.uncertainTitle')}.</strong> {t('seller.orders.panel.uncertainText')}
          </span>
        </p>
      )}
      {state?.requestState === 'FAILED' && (
        <p className="seller-note seller-note--warning" role="status">
          <Icon name="alert" size={18} />
          <span>{t('seller.orders.panel.failedText', { error: state.lastProviderError ?? '—' })}</span>
        </p>
      )}
      {providers.length === 0 ? (
        <p className="seller-note seller-note--warning">
          <Icon name="alert" size={18} />
          <span>{t('seller.orders.errors.provider')}</span>
        </p>
      ) : (
        <>
          <div className="seller-form__row seller-form__row--3">
            <Select label={t('seller.orders.panel.mode')} options={modeOptions} value={form.mode} disabled={pending || busy || quoting || !!order.shippingPlan} onChange={(value) => set({ mode: value })} hint={selectedMode?.description} />
            <Select label={t('seller.orders.panel.carrier')} options={providers.map((p) => ({ id: p.code, name: p.name }))} value={form.carrierCode} disabled={pending || busy || quoting || !!order.shippingPlan} onChange={(value) => set({ carrierCode: value })} />
            {manual && <Input label={t('seller.orders.panel.trackingManual')} value={form.trackingNumber} maxLength={120} onChange={(e) => set({ trackingNumber: e.target.value })} />}
          </div>
          {order.shippingPlan && <p className="field__hint">{t('seller.orders.panel.planPrefill')}</p>}
          <div className="seller-form__row seller-form__row--4">
            {['weightGram', 'lengthCm', 'widthCm', 'heightCm'].map((key) => (
              <Input key={key} label={t(`seller.orders.panel.${key.replace(/Gram|Cm/, '')}`)} inputMode="numeric" value={form[key]} disabled={busy || quoting || (pending && !!state.parcel)} onChange={(e) => set({ [key]: digits(e.target.value) })} />
            ))}
          </div>
          {ghn && (
            <div className="seller-form__row seller-form__row--3">
              <Input label={t('seller.orders.panel.ghnWardIdV2')} inputMode="numeric" value={form.ghnToWardIdV2} hint={t('seller.orders.panel.ghnHint')} onChange={(e) => set({ ghnToWardIdV2: digits(e.target.value) })} />
              <Input label={t('seller.orders.panel.ghnDistrictId')} inputMode="numeric" value={form.ghnToDistrictId} onChange={(e) => set({ ghnToDistrictId: digits(e.target.value) })} />
              <Input label={t('seller.orders.panel.ghnWardCode')} value={form.ghnToWardCode} maxLength={20} onChange={(e) => set({ ghnToWardCode: e.target.value.replace(/[^0-9A-Za-z]/g, '') })} />
            </div>
          )}
          <ShippingFeeBreakdown order={order} feeMinor={quote?.feeMinor} />
          {!quote && <p className="field__hint">{t('seller.orders.panel.quoteRequired')}</p>}
          {quote && (
            <p className="seller-note" role="status">
              <Icon name="truck" size={18} />
              <span>
                {[
                  quote.estimatedDeliveryAt && t('seller.orders.panel.quoteEta', { date: formatDateTime(quote.estimatedDeliveryAt, language) }),
                  quote.sandbox && t('seller.orders.panel.quoteSandbox'),
                ].filter(Boolean).join(' · ')}
              </span>
            </p>
          )}
        </>
      )}
      <div className="seller-form__actions">
        {cancelBtn}
        <Button variant="outline" disabled={busy || quoting || !valid || manual || !selectedMode?.available} onClick={runQuote}>
          {t('seller.orders.panel.quote')}
        </Button>
        <Button disabled={busy || quoting || !valid || !selectedMode?.available || (!manual && !quote)} onClick={() => onRun((shopId) => requestShipping(shopId, order.id, form), 'seller.orders.toast.requested')}>
          {state?.requestState === 'UNCERTAIN' ? t('seller.orders.panel.retry') : t('seller.orders.panel.request')}
        </Button>
      </div>
    </>
  );
}

// Báo sai lệch vận chuyển — shop KHÔNG tự sửa trạng thái/COD; vận hành nền tảng xử lý.
function DisputeForm({ order, busy, onRun }) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  return (
    <div className="seller-form dispute-form">
      <Textarea label={t('seller.orders.panel.disputeTitle')} value={reason} maxLength={500} rows={2} placeholder={t('seller.orders.panel.disputePlaceholder')} onChange={(e) => setReason(e.target.value)} />
      <div className="seller-form__actions">
        <Button
          variant="outline"
          disabled={busy || !reason.trim()}
          onClick={async () => {
            if (await onRun((shopId) => reportShippingDispute(shopId, order.id, reason), 'seller.orders.toast.disputed', { keepOrder: true })) setReason('');
          }}
        >
          {t('seller.orders.panel.disputeSubmit')}
        </Button>
      </div>
    </div>
  );
}

// Khối VIỆC CẦN LÀM theo trạng thái đơn (đặt trên cùng để người bán thấy ngay)
function ActionPanel({ order, state, modes, providers, busy, onRun, onError, onCancel }) {
  const { can } = useSeller();
  const { t } = useLanguage();
  const [note, setNote] = useState('');

  // Cùng luật với backend: vận đơn đã được hãng xác nhận (và chưa bị hủy) thì không hủy đơn được nữa.
  const activeShipment = state?.requestState === 'CONFIRMED' && state?.status !== 'CANCELLED';
  const canCancel = can('shop.orders.process') && CANCELLABLE.includes(order.status) && !activeShipment;
  const cancelBtn = canCancel && (
    <Button variant="outline" className="btn--danger-outline" disabled={busy} onClick={onCancel}>
      {t('seller.orders.actions.cancel')}
    </Button>
  );
  const disputeForm = can('shop.shipping.dispute') && state && <DisputeForm order={order} busy={busy} onRun={onRun} />;

  if (order.status === 'PENDING_CONFIRMATION' && can('shop.orders.process')) {
    return (
      <section className="account-card action-panel">
        <h2 className="account-card__title">
          <Icon name="clock" size={18} />
          {t('seller.orders.panel.confirmTitle')}
        </h2>
        <p className="account-muted">{t('seller.orders.panel.confirmText')}</p>
        <Textarea label={t('seller.orders.panel.sellerNote')} value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} />
        <div className="seller-form__actions">
          {cancelBtn}
          <Button disabled={busy} onClick={() => onRun((shopId) => confirmShopOrder(shopId, order.id, note), 'seller.orders.toast.confirmed')}>
            {t('seller.orders.actions.confirm')}
          </Button>
        </div>
      </section>
    );
  }

  if (order.status === 'PROCESSING' && can('shop.orders.process')) {
    return (
      <section className="account-card action-panel">
        <h2 className="account-card__title">
          <Icon name="package" size={18} />
          {t('seller.orders.panel.packTitle')}
        </h2>
        <p className="account-muted">{t('seller.orders.panel.packText')}</p>
        <div className="seller-form__actions">
          {cancelBtn}
          <Button disabled={busy} onClick={() => onRun((shopId) => markReadyToShip(shopId, order.id), 'seller.orders.toast.packed')}>
            {t('seller.orders.actions.pack')}
          </Button>
        </div>
      </section>
    );
  }

  const legacyPending = state && ['PENDING', 'UNCERTAIN'].includes(state.requestState) && !SHIPPING_MODES.includes(state.providerMode);
  if (order.status === 'READY_TO_SHIP' && (state?.requestState === 'CONFIRMED' || legacyPending)) {
    return (
      <section className="account-card action-panel">
        <h2 className="account-card__title">
          <Icon name="truck" size={18} />
          {t('seller.orders.panel.waitingTitle')}
        </h2>
        <p className="account-muted">{t(legacyPending ? 'seller.orders.panel.legacyPendingText' : 'seller.orders.panel.waitingText')}</p>
        {disputeForm}
      </section>
    );
  }

  if (order.status === 'READY_TO_SHIP' && can('shop.shipping.request')) {
    return (
      <section className="account-card action-panel">
        <h2 className="account-card__title">
          <Icon name="truck" size={18} />
          {t('seller.orders.panel.shipTitle')}
        </h2>
        <p className="account-muted">{t('seller.orders.panel.shipText')}</p>
        <ShippingRequestForm
          key={`${state?.requestState ?? 'new'}-${modes.length}`}
          order={order}
          state={state}
          modes={modes}
          providers={providers}
          busy={busy}
          onRun={onRun}
          onError={onError}
          cancelBtn={cancelBtn}
        />
      </section>
    );
  }

  if (['SHIPPED', 'DELIVERED'].includes(order.status)) {
    const delivered = order.status === 'DELIVERED';
    return (
      <section className="account-card action-panel">
        <h2 className="account-card__title">
          <Icon name="truck" size={18} />
          {t(delivered ? 'seller.orders.panel.deliveredTitle' : 'seller.orders.panel.inTransitTitle')}
        </h2>
        <p className="account-muted">{t(delivered ? 'seller.orders.panel.deliveredText' : 'seller.orders.panel.inTransitText')}</p>
        {disputeForm}
      </section>
    );
  }

  return null;
}

function OrderDetail({ shopId, shopOrderId, onNotify }) {
  const { t, language } = useLanguage();
  const [order, setOrder] = useState(null);
  const [providers, setProviders] = useState([]);
  const [modes, setModes] = useState([]);
  const [shipping, setShipping] = useState({ state: null, disputes: [] });
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');

  // Trạng thái yêu cầu vận chuyển + báo cáo sai lệch của đơn (404 = chưa có yêu cầu vận chuyển).
  const loadShipping = useCallback(async () => {
    const [state, disputes] = await Promise.all([
      getShippingState(shopId, shopOrderId).catch(() => null),
      getShopDisputes(shopId).catch(() => []),
    ]);
    setShipping({ state, disputes: disputes.filter((d) => d.shopOrderId === shopOrderId) });
  }, [shopId, shopOrderId]);

  const load = useCallback(async () => {
    try {
      const [data, list, modeList] = await Promise.all([
        getShopOrder(shopId, shopOrderId),
        getShopShippingProviders(shopId),
        getShippingModes().catch(() => []),
        loadShipping(),
      ]);
      setOrder(data);
      setProviders(list);
      setModes(modeList);
      setStatus('success');
    } catch (error) {
      setStatus(error?.status === 404 ? 'notFound' : 'error');
    }
  }, [shopId, shopOrderId, loadShipping]);

  useEffect(() => {
    load();
  }, [load]);

  const notifyError = (message) => onNotify?.('error', message);

  // keepOrder: hành động không trả về đơn (vd. báo sai lệch). Luôn tải lại trạng thái vận chuyển,
  // kể cả khi lỗi, vì yêu cầu bị UNCERTAIN/FAILED vẫn được ghi lại ở máy chủ.
  const run = async (action, successKey, { keepOrder = false } = {}) => {
    setBusy(true);
    try {
      const result = await action(shopId);
      if (!keepOrder) setOrder(result);
      onNotify?.('success', t(successKey));
      return true;
    } catch (error) {
      console.error(error);
      notifyError(shippingErrorMessage(t, error));
      return false;
    } finally {
      await loadShipping();
      setBusy(false);
    }
  };

  if (status === 'loading') return <div className="account-skeleton" />;
  if (status !== 'success') {
    return (
      <div className="account-card">
        <EmptyState tone={status === 'error' ? 'error' : 'default'} icon="receipt" title={status === 'error' ? t('account.loadError') : t('seller.orders.notFound')} action={<Button as={Link} to="/seller/orders" variant="outline">{t('seller.orders.backToList')}</Button>} />
      </div>
    );
  }

  const step = STEPS.indexOf(order.status);
  const closed = ['CANCELLED', 'RETURNED'].includes(order.status);
  const shipment = order.shipment;
  const shippingState = shipping.state;

  return (
    <SellerPage
      title={t('seller.orders.detailTitle', { code: order.shopOrderNumber })}
      subtitle={t('seller.orders.detailSubtitle', { order: order.orderNumber, date: formatDateTime(order.placedAt, language) })}
      badge={<StatusBadge tone={statusTone(order.status)}>{t(`shopOrderStatus.${order.status}`)}</StatusBadge>}
      back={{ to: '/seller/orders', label: t('seller.nav.orders') }}
    >
      <div className="account-card">
        {closed ? (
          <p className="order-cancelled" role="status">
            <Icon name="info" size={18} />
            {order.status === 'CANCELLED'
              ? t('seller.orders.cancelledAt', { date: formatDateTime(order.cancelledAt, language), reason: order.cancelReason ?? '—' })
              : t('seller.orders.returnedNote')}
          </p>
        ) : (
          <ol className="order-steps order-steps--6">
            {STEPS.map((id, index) => (
              <li key={id} className={`order-steps__step ${index <= step ? 'order-steps__step--done' : ''} ${index === step ? 'order-steps__step--current' : ''}`}>
                <span className="order-steps__dot" aria-hidden="true">
                  {index < step || (index === step && id === 'COMPLETED') ? <Icon name="check" size={16} /> : index + 1}
                </span>
                <span className="order-steps__label">{t(`shopOrderStatus.${id}`)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <ActionPanel order={order} state={shippingState} modes={modes} providers={providers} busy={busy} onRun={run} onError={notifyError} onCancel={() => setCancelOpen(true)} />

      <div className="seller-detail">
        <div className="seller-detail__main">
          <section className="account-card shop-order">
            <header className="shop-order__head">
              <p className="shop-order__title">
                <Icon name="package" size={18} />
                {t('seller.orders.itemsTitle', { count: order.items.reduce((s, i) => s + i.quantity, 0) })}
              </p>
            </header>
            <ul className="order-items">
              {order.items.map((item) => (
                <li key={item.id} className="order-item">
                  <span className="item-thumb" aria-hidden="true">
                    {item.imageUrl ? <img src={item.imageUrl} alt="" /> : <Icon name="hanger" size={26} />}
                  </span>
                  <div className="order-item__info">
                    <p className="order-item__name">{item.productName}</p>
                    <p className="account-muted">
                      {formatOptions(item.options)} · SKU <code className="sku">{item.sellerSku}</code>
                    </p>
                    <p className="account-muted">
                      {formatPrice(item.unitPriceMinor, language)} × {item.quantity}
                    </p>
                  </div>
                  <div className="order-item__price">
                    <strong>{formatPrice(item.lineTotalMinor, language)}</strong>
                  </div>
                </li>
              ))}
            </ul>
            <footer className="shop-order__foot">
              <dl className="order-sum seller-order-sum">
                <div>
                  <dt>{t('orderDetail.subtotal')}</dt>
                  <dd>{formatPrice(order.itemsSubtotalMinor, language)}</dd>
                </div>
                <div>
                  <dt>{t('orderDetail.shipping')}</dt>
                  <dd>{formatPrice(order.shippingFeeMinor, language)}</dd>
                </div>
                {order.discountTotalMinor > 0 && (
                  <div>
                    <dt>{t('orderDetail.discount')}</dt>
                    <dd>−{formatPrice(order.discountTotalMinor, language)}</dd>
                  </div>
                )}
                <div className="order-sum__total">
                  <dt>{t('orders.total')}</dt>
                  <dd>{formatPrice(order.totalMinor, language)}</dd>
                </div>
              </dl>
            </footer>
          </section>

          {shipment && (
            <section className="account-card">
              <h2 className="account-card__title seller-section-title">
                <Icon name="truck" size={18} />
                {t('seller.orders.shipmentTitle')}
              </h2>
              <dl className="info-list">
                <div className="info-list__row">
                  <dt>{t('seller.orders.panel.carrier')}</dt>
                  <dd>{shipment.carrierCode}</dd>
                </div>
                <div className="info-list__row">
                  <dt>{t('returns.trackingNumber')}</dt>
                  <dd>{shipment.trackingNumber ?? '—'}</dd>
                </div>
                <div className="info-list__row">
                  <dt>{t('seller.orders.shipmentStatusLabel')}</dt>
                  <dd>
                    <StatusBadge tone={statusTone(shipment.status)}>{t(`seller.shipmentStatus.${shipment.status}`)}</StatusBadge>
                  </dd>
                </div>
                {shipment.estimatedDeliveryAt && (
                  <div className="info-list__row">
                    <dt>{t('delivery.label')}</dt>
                    <dd>{formatDateTime(shipment.estimatedDeliveryAt, language)}</dd>
                  </div>
                )}
                {shippingState && (
                  <>
                    <div className="info-list__row">
                      <dt>{t('seller.orders.panel.mode')}</dt>
                      <dd>{t(`seller.orders.panel.modes.${shippingState.providerMode}`)}</dd>
                    </div>
                    <div className="info-list__row">
                      <dt>{t('seller.orders.panel.requestState')}</dt>
                      <dd>
                        <StatusBadge tone={statusTone(shippingState.requestState)}>{t(`seller.orders.panel.requestStates.${shippingState.requestState}`)}</StatusBadge>
                        {shippingState.bookingAttempt > 1 && <span className="cell-sub">{t('seller.orders.panel.attempt')} {shippingState.bookingAttempt}</span>}
                      </dd>
                    </div>
                    {shippingState.lastProviderStatus && (
                      <div className="info-list__row">
                        <dt>{t('seller.orders.panel.providerStatus')}</dt>
                        <dd>
                          <code className="sku">{shippingState.lastProviderStatus}</code>
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </dl>
              {shippingState?.providerFeeMinor != null && <ShippingFeeBreakdown order={order} feeMinor={shippingState.providerFeeMinor} />}
              {shippingState?.sandbox && (
                <p className="seller-note" role="note">
                  <Icon name="info" size={18} />
                  <span>{t('seller.orders.panel.sandboxNote')}</span>
                </p>
              )}
              <ol className="timeline seller-timeline">
                {[...shipment.events].reverse().map((event) => (
                  <li key={event.id} className="timeline__item">
                    <p className="timeline__title">{t(`seller.shipmentStatus.${event.status}`)}</p>
                    {(event.location || event.description) && <p className="account-muted">{[event.location, event.description].filter(Boolean).join(' · ')}</p>}
                    <time className="timeline__time">{formatDateTime(event.occurredAt, language)}</time>
                  </li>
                ))}
              </ol>
              {shipping.disputes.length > 0 && (
                <>
                  <h3 className="seller-subtitle">{t('seller.orders.panel.disputesTitle')}</h3>
                  <ul className="seller-disputes">
                    {shipping.disputes.map((d) => (
                      <li key={d.id}>
                        <StatusBadge tone={statusTone(d.status)}>{t(`seller.orders.panel.disputeStatus.${d.status}`)}</StatusBadge>
                        <p>{d.reason}</p>
                        {d.resolutionNote && <p className="account-muted">{d.resolutionNote}</p>}
                        <time className="timeline__time">{formatDateTime(d.resolvedAt ?? d.createdAt, language)}</time>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
        </div>

        <aside className="seller-detail__side">
          <section className="account-card">
            <h2 className="account-card__title seller-section-title">
              <Icon name="mapPin" size={18} />
              {t('orderDetail.recipient')}
            </h2>
            <address className="order-address">
              <strong>{order.recipient.recipientName}</strong>
              <span>{order.recipient.recipientPhone}</span>
              <span className="account-muted">{formatAddressLine(order.recipient)}</span>
            </address>
          </section>
          <section className="account-card">
            <h2 className="account-card__title seller-section-title">
              <Icon name="card" size={18} />
              {t('orderDetail.paymentTitle')}
            </h2>
            <dl className="order-sum">
              <div>
                <dt>{t('orderDetail.method')}</dt>
                <dd>{t(`paymentMethod.${order.paymentMethod}`)}</dd>
              </div>
              {order.paymentMethod === 'COD' && (
                <div>
                  <dt>{t('seller.nav.cod')}</dt>
                  <dd>
                    <Link to="/seller/cod" className="account-link">
                      {t('seller.orders.viewCod')}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
          </section>
          {(order.buyerNote || order.sellerNote) && (
            <section className="account-card">
              <h2 className="account-card__title seller-section-title">
                <Icon name="doc" size={18} />
                {t('seller.orders.notes')}
              </h2>
              {order.buyerNote && (
                <p className="order-note">
                  <strong>{t('seller.orders.buyerNote')}:</strong> {order.buyerNote}
                </p>
              )}
              {order.sellerNote && (
                <p className="order-note">
                  <strong>{t('seller.orders.panel.sellerNote')}:</strong> {order.sellerNote}
                </p>
              )}
            </section>
          )}
          <section className="account-card">
            <h2 className="account-card__title seller-section-title">
              <Icon name="clock" size={18} />
              {t('seller.orders.timeline')}
            </h2>
            <dl className="order-sum">
              {[
                ['placedAt', order.placedAt],
                ['confirmedAt', order.confirmedAt],
                ['shippedAt', shipment?.shippedAt],
                ['deliveredAt', shipment?.deliveredAt],
                ['completedAt', order.completedAt],
                ['cancelledAt', order.cancelledAt],
              ]
                .filter(([, value]) => value)
                .map(([key, value]) => (
                  <div key={key}>
                    <dt>{t(`seller.orders.times.${key}`)}</dt>
                    <dd>{formatDateTime(value, language)}</dd>
                  </div>
                ))}
            </dl>
          </section>
        </aside>
      </div>

      <Dialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        size="sm"
        title={t('seller.orders.cancelTitle')}
        description={t('seller.orders.cancelText')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              {t('cancelOrder.keep')}
            </Button>
            <Button
              className="btn--danger"
              disabled={busy || !reason.trim()}
              onClick={async () => {
                if (await run((id) => cancelShopOrder(id, order.id, reason), 'seller.orders.toast.cancelled')) {
                  setCancelOpen(false);
                  setReason('');
                }
              }}
            >
              {t('cancelOrder.confirm')}
            </Button>
          </>
        }
      >
        <Textarea label={t('seller.orders.cancelReason')} value={reason} maxLength={500} rows={3} placeholder={t('seller.orders.cancelPlaceholder')} onChange={(e) => setReason(e.target.value)} />
      </Dialog>
    </SellerPage>
  );
}

/**
 * /seller/orders/:shopOrderId — Xử lý 1 đơn của shop (GET /shops/{shopId}/orders/{id}).
 * Trên cùng là khối VIỆC CẦN LÀM theo trạng thái:
 *   Chờ xác nhận -> Xác nhận | Đang chuẩn bị -> Đã đóng gói | Chờ lấy hàng -> Gửi yêu cầu vận chuyển
 *   (MOCK / GHN Staging / hãng ngoài; báo giá; gửi lại an toàn khi hãng không phản hồi)
 *   Đã tạo vận đơn / Đang giao / Đã giao -> chỉ xem + báo sai lệch. Shop KHÔNG tự xác nhận giao hàng hay COD.
 *   Hủy đơn: được trước khi hãng xác nhận vận đơn, bắt buộc nhập lý do.
 */
function SellerOrderDetailScreen({ onNotify }) {
  const { shopOrderId } = useParams();
  const { shopId } = useSeller();
  return (
    <RequireShop>
      <OrderDetail key={`${shopId}-${shopOrderId}`} shopId={shopId} shopOrderId={shopOrderId} onNotify={onNotify} />
    </RequireShop>
  );
}

export default SellerOrderDetailScreen;
