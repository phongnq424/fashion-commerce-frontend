import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Icon from '@shared/components/common/Icon';
import Input from '@shared/components/common/Input';
import Select from '@shared/components/common/FieldSelect';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { getShipment, resolveShippingDispute, SIMULATABLE_EVENTS, simulateShipmentEvent, syncShipment } from '../../services/platformService';
import { formatPrice } from '@shared/utils/format';
import { formatDateTime, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, ReasonDialog, useErrorText } from '../components/AdminParts';
import './ShipmentDetailScreen.css';

/**
 * /shipping/:shipmentId — Chi tiết 1 vận đơn cho vận hành nền tảng.
 *   - MOCK / MANUAL: mô phỏng sự kiện của hãng (đi qua cùng inbox idempotent như webhook/polling GHN).
 *   - GHN_STAGING: "Đồng bộ" đọc trạng thái từ GHN Staging (không có Production).
 *   - Inbox sự kiện: mỗi sự kiện chỉ áp dụng 1 lần (APPLIED / IGNORED / DUPLICATE).
 *   - Báo cáo sai lệch của shop: vận hành ghi chú cách xử lý rồi đóng.
 */
function ShipmentDetailScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const { shipmentId } = useParams();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [event, setEvent] = useState({ providerStatus: SIMULATABLE_EVENTS[0], externalEventId: '', location: '', description: '' });
  const [resolving, setResolving] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getShipment(shipmentId));
      setStatus('success');
    } catch (error) {
      setStatus(error?.status === 403 ? 'forbidden' : 'error');
    }
  }, [shipmentId]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action, successKey) => {
    setBusy(true);
    try {
      setData(await action());
      onNotify?.('success', t(successKey));
      return true;
    } catch (error) {
      onNotify?.('error', errorText(error));
      await load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const back = { to: '/shipping', label: t('market.admin.nav.shipping') };
  if (status !== 'success') {
    return (
      <AdminPage title={t('market.admin.shipping.title')} back={back}>
        <section className="account-card"><ListState status={status} onRetry={load} /></section>
      </AdminPage>
    );
  }

  const s = data.shipment;
  const simulatable = ['MOCK', 'MANUAL'].includes(s.providerMode) && s.requestState === 'CONFIRMED';
  const syncable = s.providerMode === 'GHN_STAGING' && s.requestState === 'CONFIRMED';

  return (
    <AdminPage
      title={s.shopOrderNumber}
      subtitle={`${s.shopName} · ${t(`seller.orders.panel.modes.${s.providerMode}`, { defaultValue: s.providerMode })} · ${s.carrierCode}`}
      back={back}
      badge={<StatusBadge tone={statusTone(s.status)}>{t(`seller.shipmentStatus.${s.status}`, { defaultValue: s.status })}</StatusBadge>}
      actions={
        syncable && (
          <Button variant="outline" disabled={busy} onClick={() => run(() => syncShipment(s.id), 'market.admin.shipping.synced')}>
            <Icon name="refresh" size={16} />
            {t('market.admin.shipping.sync')}
          </Button>
        )
      }
    >
      {/* Thẻ tóm tắt: mã vận đơn nổi bật + các chỉ số chính xếp thành ô ngang hàng */}
      <section className="account-card ship-summary">
        <div className="ship-summary__lead">
          <span className="ship-summary__icon"><Icon name="truck" size={22} /></span>
          <div className="ship-summary__id">
            <span className="ship-summary__label">{t('returns.trackingNumber')}</span>
            <code className="ship-summary__tracking">{s.trackingNumber ?? '—'}</code>
          </div>
          <StatusBadge tone={statusTone(s.requestState)}>
            {t(`seller.orders.panel.requestStates.${s.requestState}`, { defaultValue: s.requestState })}
          </StatusBadge>
        </div>
        <dl className="ship-facts">
          <Fact label={t('seller.orders.panel.providerStatus')}>
            {s.lastProviderStatus ? <code className="ship-code">{s.lastProviderStatus}</code> : '—'}
          </Fact>
          <Fact label={t('seller.orders.columns.status')}>
            {t(`shopOrderStatus.${s.shopOrderStatus}`, { defaultValue: s.shopOrderStatus })}
          </Fact>
          <Fact label={t('seller.orders.panel.providerFee')}>
            {s.providerFeeMinor != null ? formatPrice(s.providerFeeMinor, language) : '—'}
          </Fact>
          <Fact label={t('seller.cod.codStatus')}>
            {s.codStatus ? <StatusBadge tone={statusTone(s.codStatus)}>{t(`seller.codStatus.${s.codStatus}`)}</StatusBadge> : '—'}
          </Fact>
          <Fact label={t('seller.orders.times.deliveredAt')}>
            {s.deliveredAt ? formatDateTime(s.deliveredAt, language) : '—'}
          </Fact>
        </dl>
        {s.lastProviderError && (
          <p className="ship-callout ship-callout--danger">
            <Icon name="alert" size={16} />
            <span><strong>{t('market.admin.shipping.lastError')}:</strong> {s.lastProviderError}</span>
          </p>
        )}
        {s.providerMode !== 'MANUAL' && (
          <p className="ship-callout">
            <Icon name="info" size={16} />
            <span>{t('seller.orders.panel.sandboxNote')}</span>
          </p>
        )}
      </section>

      <div className="admin-detail ship-detail">
        <div className="admin-detail__main">
          <section className="account-card">
            <h2 className="account-card__title admin-section-title"><Icon name="clock" size={18} />{t('market.admin.shipping.events')}</h2>
            {data.events.length === 0 ? (
              <p className="ship-empty">{t('market.admin.empty')}</p>
            ) : (
              <ol className="ship-timeline">
                {[...data.events].reverse().map((e) => (
                  <li key={e.id} className="ship-timeline__item">
                    <div className="ship-timeline__head">
                      <p className="ship-timeline__title">{t(`seller.shipmentStatus.${e.status}`, { defaultValue: e.status })}</p>
                      <time className="ship-timeline__time">{formatDateTime(e.occurredAt, language)}</time>
                    </div>
                    {(e.location || e.description) && (
                      <p className="ship-timeline__text">{[e.location, e.description].filter(Boolean).join(' · ')}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="account-card admin-card ship-inbox">
            <header className="ship-inbox__head">
              <h2 className="account-card__title"><Icon name="doc" size={18} />{t('market.admin.shipping.inbox')}</h2>
              <p className="account-muted">{t('market.admin.shipping.inboxText')}</p>
            </header>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>{t('market.admin.shipping.source')}</th>
                    <th>{t('seller.orders.panel.providerStatus')}</th>
                    <th>{t('market.admin.shipping.outcome')}</th>
                    <th>{t('market.admin.shipping.receivedAt')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inbox.map((i) => (
                    <tr key={i.id}>
                      <td>{i.source}<span className="cell-sub"><code className="sku">{i.externalKey}</code></span></td>
                      <td><code className="sku">{i.providerStatus}</code></td>
                      <td><StatusBadge tone={i.outcome === 'APPLIED' ? 'success' : 'muted'}>{i.outcome ?? '—'}</StatusBadge></td>
                      <td>{formatDateTime(i.receivedAt, language)}</td>
                    </tr>
                  ))}
                  {data.inbox.length === 0 && <tr><td colSpan={4} className="admin-table__empty">{t('market.admin.empty')}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="admin-detail__side">
          {simulatable && (
            <section className="account-card ship-simulate">
              <h2 className="account-card__title"><Icon name="bolt" size={18} />{t('market.admin.shipping.simulateTitle')}</h2>
              <p className="ship-simulate__text">{t('market.admin.shipping.simulateText')}</p>
              <form
                className="ship-simulate__form"
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  if (await run(() => simulateShipmentEvent(s.id, event), 'market.admin.shipping.simulated')) setEvent({ ...event, externalEventId: '', description: '' });
                }}
              >
                <Select
                  label={t('market.admin.shipping.newStatus')}
                  options={SIMULATABLE_EVENTS.map((code) => ({ id: code, name: t(`seller.shipmentStatus.${code}`) }))}
                  value={event.providerStatus}
                  onChange={(value) => setEvent({ ...event, providerStatus: value })}
                />
                <Input label={t('market.admin.shipping.location')} value={event.location} maxLength={200} onChange={(e) => setEvent({ ...event, location: e.target.value })} />
                <Input label={t('market.admin.shipping.description')} value={event.description} maxLength={500} onChange={(e) => setEvent({ ...event, description: e.target.value })} />
                <Input label={t('market.admin.shipping.eventId')} hint={t('market.admin.shipping.eventIdHint')} value={event.externalEventId} maxLength={120} onChange={(e) => setEvent({ ...event, externalEventId: e.target.value })} />
                <Button type="submit" fullWidth disabled={busy || !event.providerStatus}>
                  <Icon name="send" size={16} />
                  {t('market.admin.shipping.simulate')}
                </Button>
              </form>
            </section>
          )}

          <section className="account-card">
            <h2 className="account-card__title admin-section-title"><Icon name="flag" size={18} />{t('market.admin.nav.shippingDisputes')}</h2>
            {data.disputes.length === 0 && <p className="ship-empty">{t('market.admin.empty')}</p>}
            <ul className="admin-disputes">
              {data.disputes.map((d) => (
                <li key={d.id}>
                  <StatusBadge tone={statusTone(d.status)}>{t(`seller.orders.panel.disputeStatus.${d.status}`, { defaultValue: d.status })}</StatusBadge>
                  <p>{d.reason}</p>
                  {d.resolutionNote && <p className="account-muted">{d.resolutionNote}</p>}
                  <time className="timeline__time">{formatDateTime(d.resolvedAt ?? d.createdAt, language)}</time>
                  {d.status === 'OPEN' && (
                    <button type="button" className="text-btn" onClick={() => setResolving(d)}>{t('market.admin.shipping.resolve')}</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <ReasonDialog
        open={resolving !== null}
        title={t('market.admin.shipping.resolve')}
        description={resolving?.reason}
        confirmLabel={t('market.admin.shipping.resolve')}
        onClose={() => setResolving(null)}
        onConfirm={async ({ reason }) => {
          try {
            await resolveShippingDispute(resolving.id, reason);
            onNotify?.('success', t('market.admin.shipping.resolved'));
            setResolving(null);
            await load();
          } catch (error) {
            onNotify?.('error', errorText(error));
          }
        }}
      />
    </AdminPage>
  );
}

function Fact({ label, children }) {
  return (
    <div className="ship-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default ShipmentDetailScreen;
