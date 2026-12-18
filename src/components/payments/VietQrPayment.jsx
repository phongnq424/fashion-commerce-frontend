import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../common/Button';
import { useLanguage } from '../../hooks/useLanguage';
import { formatPrice } from '../../utils/format';
import { getMyOrder, cancelMyOrder } from '../../services/myOrderService';
import { getVietQr, getVietQrStatus, isTerminalQr, paymentSecondsLeft } from '../../services/vietQrService';
import './VietQrPayment.css';

export default function VietQrPayment({ order, onPaid, onCancelled }) {
  const { t, language } = useLanguage();
  const [view, setView] = useState(null), [error, setError] = useState(false), [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false), [now, setNow] = useState(Date.now), [offset, setOffset] = useState(0);
  const [copied, setCopied] = useState('');
  const paymentId = order.payment.id;
  const apply = useCallback(next => {
    setView(next); setError(false);
    const server = Date.parse(next.serverTime);
    if (Number.isFinite(server)) setOffset(server - Date.now());
  }, []);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    let active = true, timer;
    const controller = new AbortController();
    const check = async (generate = false) => {
      try {
        const next = await (generate ? getVietQr : getVietQrStatus)(paymentId, controller.signal);
        if (!active) return;
        apply(next);
        if (next.status === 'PAID' && next.orderStatus !== 'CANCELLED') {
          const paidOrder = await getMyOrder(order.id);
          if (active) onPaid?.(paidOrder);
        } else if (next.orderStatus === 'CANCELLED' && order.status !== 'CANCELLED') {
          const cancelledOrder = await getMyOrder(order.id);
          if (active) onCancelled?.(cancelledOrder);
        }
        if (!isTerminalQr(next)) timer = setTimeout(() => check(), 5000);
      } catch (err) {
        if (active && err.name !== 'AbortError') { setError(true); timer = setTimeout(() => check(), 10000); }
      } finally { if (active) setLoading(false); }
    };
    check(true);
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [order.id, order.status, paymentId, onPaid, onCancelled, apply]);
  const reload = async () => {
    setLoading(true);
    try { const next = await getVietQr(paymentId); apply(next);
      if (next.status === 'PAID' && next.orderStatus !== 'CANCELLED') onPaid?.(await getMyOrder(order.id));
      else if (next.orderStatus === 'CANCELLED' && order.status !== 'CANCELLED') onCancelled?.(await getMyOrder(order.id));
    } catch { setError(true); } finally { setLoading(false); }
  };
  const cancel = async () => {
    setCancelling(true);
    try { const result = await cancelMyOrder(order.id, t('vietqr.cancelReason'));
      setView(current => ({ ...current, status: result.payment?.status ?? 'CANCELLED', orderStatus: result.status }));
      onCancelled?.(result);
    } catch { setError(true); } finally { setCancelling(false); }
  };
  const copy = async (name, value) => { try { await navigator.clipboard.writeText(value); setCopied(name); } catch { setCopied(''); } };
  const seconds = paymentSecondsLeft(view?.expiresAt ?? order.payment.expiresAt, offset, now);
  const cancelled = view?.orderStatus === 'CANCELLED' || order.status === 'CANCELLED';
  const paid = view?.status === 'PAID' || order.payment.status === 'PAID';
  const ended = cancelled || ['EXPIRED', 'CANCELLED', 'FAILED'].includes(view?.status);
  const title = paid ? cancelled ? view?.cancellationRefunded ? 'refunded' : 'refundPending' : 'paid' : ended || seconds === 0 ? 'expired' : 'title';
  return <section className="account-card checkout-section qr-payment" aria-labelledby={`qr-title-${paymentId}`}>
    <h2 id={`qr-title-${paymentId}`} className="account-card__title">{t(`vietqr.${title}`)}</h2>
    <p className="account-muted">{t('vietqr.order', { order: order.orderNumber })}</p>
    <p className="qr-payment__amount">{formatPrice(view?.amountMinor ?? order.grandTotalMinor, language)}</p>
    {!ended && !paid && seconds > 0 && <p className="qr-payment__timer" role="timer" aria-label={t('vietqr.remaining')}>{t('vietqr.remaining')}: <strong>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</strong></p>}
    {view?.sandbox && <p className="seller-note seller-note--warning">{t('vietqr.sandbox')}</p>}
    {error && <p role="alert" className="field__error">{t('vietqr.connectionError')}</p>}
    {view?.issue && <p role="status" className="seller-note seller-note--warning">{t('vietqr.review')}</p>}
    {!ended && !paid && seconds > 0 && <>
      {view?.qrImageUrl ? <img className="qr-payment__image" src={view.qrImageUrl} alt={t('vietqr.imageAlt')} referrerPolicy="no-referrer" /> : <p role="status">{t(loading ? 'common.loading' : 'vietqr.retryHint')}</p>}
      {view?.qrImageUrl && <dl className="qr-payment__bank">
        <div><dt>{t('vietqr.bank')}</dt><dd>{view.bankCode}</dd></div>
        <div><dt>{t('vietqr.account')}</dt><dd>{view.bankAccount}<button type="button" className="text-btn" onClick={() => copy('account', view.bankAccount)}>{t(copied === 'account' ? 'vietqr.copied' : 'vietqr.copy')}</button></dd></div>
        <div><dt>{t('vietqr.holder')}</dt><dd>{view.accountName}</dd></div>
        <div><dt>{t('vietqr.content')}</dt><dd><strong>{view.content}</strong><button type="button" className="text-btn" onClick={() => copy('content', view.content)}>{t(copied === 'content' ? 'vietqr.copied' : 'vietqr.copy')}</button></dd></div>
      </dl>}
      <p>{t('vietqr.instructions')}</p><p className="account-muted">{t('vietqr.automatic')}</p>
    </>}
    {((!paid && (ended || seconds === 0)) || (paid && cancelled)) && <p>{t(paid && cancelled ? view?.cancellationRefunded ? 'vietqr.refundedText' : 'vietqr.refundText' : 'vietqr.expiredText')}</p>}
    <div className="qr-payment__actions">
      {!ended && !paid && seconds > 0 && <Button variant="outline" disabled={loading} onClick={reload}>{t('vietqr.reload')}</Button>}
      {!ended && !paid && <Button variant="ghost" disabled={cancelling} onClick={cancel}>{t('vietqr.cancel')}</Button>}
      <Button as={Link} to={`/account/orders/${order.id}`} variant="outline">{t('vietqr.viewOrder')}</Button>
      {view?.qrImageUrl && !ended && !paid && seconds > 0 && <a className="text-btn" href={view.qrImageUrl} target="_blank" rel="noreferrer">{t('vietqr.download')}</a>}
    </div>
  </section>;
}
