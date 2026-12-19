import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '../../../components/common/Button';
import Dialog from '../../../components/common/Dialog';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import StatusBadge from '../../../components/common/StatusBadge';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { COD_STATUSES, getAllCodCollections, getAllSettlementReleases, getCodCollection } from '../../../services/seller/codService';
import { formatPrice } from '../../../utils/format';
import { formatDateTime, statusTone } from '../../../utils/status';
import RequireShop from '../components/RequireShop';
import SellerPage from '../components/SellerPage';

const TABS = ['all', ...COD_STATUSES];

function CodTable({ shopId }) {
  const { t, language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('status')) ? params.get('status') : 'all';
  const [items, setItems] = useState([]);
  const [releases, setReleases] = useState([]);
  const [status, setStatus] = useState('loading');
  const [dialog, setDialog] = useState(null); // { item } — lịch sử thu hộ (chỉ xem)
  const [detail, setDetail] = useState(null);

  const load = useCallback(async () => {
    try {
      const [cod, released] = await Promise.all([getAllCodCollections(shopId), getAllSettlementReleases(shopId).catch(() => ({ items: [] }))]);
      setItems(cod.items);
      setReleases(released.items);
      setStatus('success');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  }, [shopId]);

  useEffect(() => {
    setStatus('loading');
    load();
  }, [load]);

  const sum = (statuses) => items.filter((c) => statuses.includes(c.status)).reduce((s, c) => s + (c.collectedAmountMinor ?? c.expectedAmountMinor), 0);
  const shown = items.filter((c) => tab === 'all' || c.status === tab);

  const open = async (item) => {
    setDialog({ item });
    setDetail(null);
    try {
      setDetail(await getCodCollection(shopId, item.id));
    } catch (error) {
      console.error(error);
      setDialog(null);
    }
  };

  return (
    <>
      <p className="seller-note" role="note">
        <Icon name="info" size={18} />
        <span>{t('seller.cod.readOnly')}</span>
      </p>

      <ul className="seller-stats seller-stats--3">
        <li className="seller-stat">
          <span className="seller-stat__value">{formatPrice(sum(['AWAITING_COLLECTION', 'COLLECTION_FAILED']), language)}</span>
          <span className="seller-stat__label">{t('seller.cod.stats.awaiting')}</span>
        </li>
        <li className="seller-stat">
          <span className="seller-stat__value">{formatPrice(sum(['COLLECTED', 'RECONCILED']), language)}</span>
          <span className="seller-stat__label">{t('seller.cod.stats.collected')}</span>
        </li>
        <li className="seller-stat">
          <span className="seller-stat__value">{formatPrice(releases.reduce((s, r) => s + r.netMinor, 0), language)}</span>
          <span className="seller-stat__label">{t('seller.cod.stats.released')}</span>
        </li>
      </ul>

      <div className="account-tabs" role="tablist" aria-label={t('seller.cod.title')}>
        {TABS.map((id) => (
          <button key={id} type="button" role="tab" className="account-tabs__tab" aria-selected={id === tab} onClick={() => setParams(id === 'all' ? {} : { status: id }, { replace: true })}>
            {id === 'all' ? t('orders.tabs.all') : t(`seller.codStatus.${id}`)}
            {status === 'success' && <span className="account-tabs__count">({id === 'all' ? items.length : items.filter((c) => c.status === id).length})</span>}
          </button>
        ))}
      </div>

      <section className="account-card seller-card">
        {status === 'loading' && <div className="account-skeleton" />}
        {status === 'error' && <EmptyState tone="error" icon="alert" title={t('account.loadError')} action={<Button variant="secondary" onClick={load}>{t('common.retry')}</Button>} />}
        {status === 'success' && (
          <div className="seller-table-wrap">
            <table className="seller-table">
              <thead>
                <tr>
                  <th>{t('seller.orders.columns.code')}</th>
                  <th className="num">{t('seller.cod.expected')}</th>
                  <th className="num">{t('seller.cod.collected')}</th>
                  <th>{t('seller.cod.orderStatus')}</th>
                  <th>{t('seller.cod.codStatus')}</th>
                  <th>{t('seller.products.columns.updated')}</th>
                  <th className="actions">{t('seller.products.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link to={`/seller/orders/${item.shopOrderId}`} className="account-link">
                        {item.shopOrderNumber}
                      </Link>
                      <span className="cell-sub">{item.orderNumber}</span>
                    </td>
                    <td className="num">{formatPrice(item.expectedAmountMinor, language)}</td>
                    <td className="num">{item.collectedAmountMinor != null ? formatPrice(item.collectedAmountMinor, language) : '—'}</td>
                    <td>{item.shopOrderStatus ? t(`shopOrderStatus.${item.shopOrderStatus}`) : '—'}</td>
                    <td>
                      <StatusBadge tone={statusTone(item.status)}>{t(`seller.codStatus.${item.status}`)}</StatusBadge>
                    </td>
                    <td>{formatDateTime(item.updatedAt, language)}</td>
                    <td className="actions">
                      <button type="button" className="text-btn" onClick={() => open(item)}>
                        {t('seller.cod.actions.history')}
                      </button>
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={7} className="seller-table__empty">
                      {t('seller.cod.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {status === 'success' && (
        <section className="account-card seller-card">
          <header className="seller-card__head">
            <h2 className="account-card__title seller-section-title">
              <Icon name="card" size={18} />
              {t('seller.cod.releases.title')}
            </h2>
            <p className="account-muted">{t('seller.cod.releases.text')}</p>
          </header>
          <div className="seller-table-wrap">
            <table className="seller-table">
              <thead>
                <tr>
                  <th>{t('seller.cod.releases.columns.order')}</th>
                  <th className="num">{t('seller.cod.releases.columns.collected')}</th>
                  <th className="num">{t('seller.cod.releases.columns.refunded')}</th>
                  <th className="num">{t('seller.cod.releases.columns.net')}</th>
                  <th>{t('seller.cod.releases.columns.reason')}</th>
                  <th>{t('seller.cod.releases.columns.ledger')}</th>
                  <th>{t('seller.cod.releases.columns.at')}</th>
                </tr>
              </thead>
              <tbody>
                {releases.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/seller/orders/${r.shopOrderId}`} className="account-link">
                        {r.shopOrderNumber}
                      </Link>
                      <span className="cell-sub">{r.providerMode}</span>
                    </td>
                    <td className="num">{formatPrice(r.collectedMinor, language)}</td>
                    <td className="num">{r.refundedMinor > 0 ? `−${formatPrice(r.refundedMinor, language)}` : '—'}</td>
                    <td className="num">
                      <strong>{formatPrice(r.netMinor, language)}</strong>
                    </td>
                    <td>{t(`seller.cod.releases.reasons.${r.releaseReason}`)}</td>
                    <td>
                      <StatusBadge tone={r.ledgerMode === 'LEDGER' ? 'success' : 'muted'}>{t(`seller.cod.releases.ledger.${r.ledgerMode}`)}</StatusBadge>
                    </td>
                    <td>{formatDateTime(r.releasedAt, language)}</td>
                  </tr>
                ))}
                {releases.length === 0 && (
                  <tr>
                    <td colSpan={7} className="seller-table__empty">
                      {t('seller.cod.releases.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        size="sm"
        title={t('seller.cod.dialogs.detail')}
        description={dialog ? `${dialog.item.shopOrderNumber} · ${formatPrice(dialog.item.expectedAmountMinor, language)}` : undefined}
        footer={
          <Button variant="ghost" onClick={() => setDialog(null)}>
            {t('common.close')}
          </Button>
        }
      >
        {!detail ? (
          <div className="account-skeleton" />
        ) : (
          <>
            <dl className="order-sum">
              {detail.collectionReference && (
                <div>
                  <dt>{t('seller.cod.reference')}</dt>
                  <dd>{detail.collectionReference}</dd>
                </div>
              )}
              {detail.reconciliationReference && (
                <div>
                  <dt>{t('seller.cod.reconcileRef')}</dt>
                  <dd>{detail.reconciliationReference}</dd>
                </div>
              )}
              {detail.failureReason && (
                <div>
                  <dt>{t('seller.cod.failReason')}</dt>
                  <dd>{detail.failureReason}</dd>
                </div>
              )}
            </dl>
            <ol className="timeline">
              {[...detail.events].reverse().map((event) => (
                <li key={event.id} className="timeline__item">
                  <p className="timeline__title">{t(`seller.codStatus.${event.toStatus}`)}</p>
                  {(event.reference || event.reason) && <p className="account-muted">{event.reference ?? event.reason}</p>}
                  <time className="timeline__time">{formatDateTime(event.occurredAt, language)}</time>
                </li>
              ))}
            </ol>
          </>
        )}
      </Dialog>
    </>
  );
}

/**
 * /seller/cod — Tiền hàng COD (CHỈ XEM): GET /shops/{shopId}/cod-payments và /settlement-releases.
 * Shop không thu tiền: hãng vận chuyển thu hộ khi giao, chuyển về sàn; sàn trả về shop (giải ngân) một lần/đơn
 * khi đơn hoàn tất. Vận chuyển mô phỏng: "đã thu" + "đã về sàn" do hệ thống ghi ngay khi giao xong.
 * 3 ô tổng tiền (hãng chưa thu • hãng đã thu • đã trả về shop) • bảng từng đơn + lịch sử • bảng giải ngân.
 */
function CodScreen() {
  const { t } = useLanguage();
  const { shopId } = useSeller();
  return (
    <SellerPage title={t('seller.cod.title')} subtitle={t('seller.cod.subtitle')}>
      <RequireShop>
        <CodTable key={shopId} shopId={shopId} />
      </RequireShop>
    </SellerPage>
  );
}

export default CodScreen;
