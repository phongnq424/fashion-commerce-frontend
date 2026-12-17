import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Icon from '@shared/components/common/Icon';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { getShipments, SHIPMENT_STATUSES, SHIPPING_MODES } from '../../services/platformService';
import { formatDateTime, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, StatusTabs } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';

/**
 * /shipping — Vận đơn của mọi shop (vận hành nền tảng, quyền platform.shipping.operate).
 * Lọc theo trạng thái vận đơn, hình thức (MOCK / GHN_STAGING / MANUAL) và mã đơn / mã vận đơn.
 * Bấm vào 1 vận đơn để mô phỏng sự kiện (MOCK/MANUAL), đồng bộ GHN Staging và xem inbox sự kiện.
 */
function ShipmentListScreen() {
  const { t, language } = useLanguage();
  const [params, setParams] = useSearchParams();
  const status = SHIPMENT_STATUSES.includes(params.get('status')) ? params.get('status') : '';
  const mode = SHIPPING_MODES.includes(params.get('mode')) ? params.get('mode') : '';
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const list = useAdminList(getShipments, { status, mode, query });

  const setFilter = (patch) => {
    const next = { status, mode, ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });
  };

  return (
    <AdminPage
      title={t('market.admin.shipping.title')}
      subtitle={t('market.admin.shipping.subtitle')}
      actions={
        <Button as={Link} to="/shipping-disputes" variant="outline" size="sm">
          <Icon name="flag" size={16} />
          {t('market.admin.nav.shippingDisputes')}
        </Button>
      }
    >
      <StatusTabs value={status} options={SHIPMENT_STATUSES} onChange={(v) => setFilter({ status: v })} labelPrefix="seller.shipmentStatus" allLabel={t('orders.tabs.all')} />
      <section className="account-card admin-card">
        <form className="admin-toolbar" onSubmit={(e) => { e.preventDefault(); setQuery(input.trim()); }}>
          <label className="admin-search">
            <Icon name="search" size={18} />
            <input type="search" value={input} placeholder={t('market.admin.shipping.search')} aria-label={t('market.admin.shipping.search')} onChange={(e) => setInput(e.target.value)} />
          </label>
          <select className="admin-select" value={mode} aria-label={t('seller.orders.panel.mode')} onChange={(e) => setFilter({ mode: e.target.value })}>
            <option value="">{t('market.admin.shipping.allModes')}</option>
            {SHIPPING_MODES.map((m) => (
              <option key={m} value={m}>{t(`seller.orders.panel.modes.${m}`)}</option>
            ))}
          </select>
        </form>
        <ListState status={list.status} onRetry={list.reload} />
        {list.status === 'success' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('seller.orders.columns.code')}</th>
                  <th>{t('market.admin.sellerReviews.shop')}</th>
                  <th>{t('seller.orders.panel.mode')}</th>
                  <th>{t('seller.orders.shipmentStatusLabel')}</th>
                  <th>{t('seller.orders.panel.requestState')}</th>
                  <th>{t('returns.trackingNumber')}</th>
                  <th>{t('seller.cod.codStatus')}</th>
                  <th>{t('market.finance.columns.createdAt')}</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/shipping/${s.id}`} className="account-link"><strong>{s.shopOrderNumber}</strong></Link>
                      <span className="cell-sub">{t(`shopOrderStatus.${s.shopOrderStatus}`, { defaultValue: s.shopOrderStatus })} · {s.paymentMethod}</span>
                    </td>
                    <td>{s.shopName}</td>
                    <td>
                      {t(`seller.orders.panel.modes.${s.providerMode}`, { defaultValue: s.providerMode })}
                      <span className="cell-sub">{s.carrierCode}</span>
                    </td>
                    <td>
                      <StatusBadge tone={statusTone(s.status)}>{t(`seller.shipmentStatus.${s.status}`, { defaultValue: s.status })}</StatusBadge>
                      {s.openDisputes > 0 && <span className="cell-sub admin-warn">{t('market.admin.shipping.openDisputes', { count: s.openDisputes })}</span>}
                    </td>
                    <td>
                      <StatusBadge tone={statusTone(s.requestState)}>{t(`seller.orders.panel.requestStates.${s.requestState}`, { defaultValue: s.requestState })}</StatusBadge>
                      {s.lastProviderError && <span className="cell-sub">{s.lastProviderError}</span>}
                    </td>
                    <td>{s.trackingNumber ? <code className="sku">{s.trackingNumber}</code> : '—'}</td>
                    <td>{s.codStatus ? t(`seller.codStatus.${s.codStatus}`, { defaultValue: s.codStatus }) : '—'}</td>
                    <td>{formatDateTime(s.updatedAt, language)}</td>
                  </tr>
                ))}
                {list.items.length === 0 && <tr><td colSpan={8} className="admin-table__empty">{t('market.admin.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
      </section>
    </AdminPage>
  );
}

export default ShipmentListScreen;
