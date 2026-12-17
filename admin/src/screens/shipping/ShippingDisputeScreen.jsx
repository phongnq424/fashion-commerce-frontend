import { useState } from 'react';
import { Link } from 'react-router-dom';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { DISPUTE_STATUSES, getShippingDisputes, resolveShippingDispute } from '../../services/platformService';
import { formatDateTime, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, ReasonDialog, ShopCell, StatusTabs, useErrorText, useShopDirectory } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';

/**
 * /shipping-disputes — Báo cáo sai lệch vận chuyển do shop gửi (thất lạc, sai trạng thái, sai phí...).
 * Shop không tự sửa trạng thái giao hàng hay COD; vận hành kiểm tra vận đơn rồi ghi chú cách xử lý.
 */
function ShippingDisputeScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const [status, setStatus] = useState('OPEN');
  const list = useAdminList(getShippingDisputes, { status });
  const shops = useShopDirectory();
  const [target, setTarget] = useState(null);

  return (
    <AdminPage title={t('market.admin.nav.shippingDisputes')} subtitle={t('market.admin.shipping.disputesSubtitle')} back={{ to: '/shipping', label: t('market.admin.nav.shipping') }}>
      <StatusTabs value={status} options={DISPUTE_STATUSES} onChange={setStatus} labelPrefix="seller.orders.panel.disputeStatus" allLabel={t('orders.tabs.all')} />
      <section className="account-card admin-card">
        <ListState status={list.status} onRetry={list.reload} />
        {list.status === 'success' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('seller.orders.columns.code')}</th>
                  <th>{t('market.admin.sellerReviews.shop')}</th>
                  <th>{t('seller.orders.panel.disputeReason')}</th>
                  <th>{t('seller.orders.columns.status')}</th>
                  <th>{t('market.finance.columns.createdAt')}</th>
                  <th className="actions" />
                </tr>
              </thead>
              <tbody>
                {list.items.map((d) => (
                  <tr key={d.id}>
                    <td><Link to={`/shipping/${d.shipmentId}`} className="account-link"><strong>{d.shopOrderNumber}</strong></Link></td>
                    <td><ShopCell shopId={d.shopId} shops={shops} compact /></td>
                    <td>{d.reason}{d.resolutionNote && <span className="cell-sub">{d.resolutionNote}</span>}</td>
                    <td><StatusBadge tone={statusTone(d.status)}>{t(`seller.orders.panel.disputeStatus.${d.status}`, { defaultValue: d.status })}</StatusBadge></td>
                    <td>{formatDateTime(d.createdAt, language)}</td>
                    <td className="actions">
                      {d.status === 'OPEN' && <button type="button" className="text-btn" onClick={() => setTarget(d)}>{t('market.admin.shipping.resolve')}</button>}
                    </td>
                  </tr>
                ))}
                {list.items.length === 0 && <tr><td colSpan={6} className="admin-table__empty">{t('market.admin.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
      </section>
      <ReasonDialog
        open={target !== null}
        title={target ? `${t('market.admin.shipping.resolve')} — ${target.shopOrderNumber}` : ''}
        description={target?.reason}
        confirmLabel={t('market.admin.shipping.resolve')}
        onClose={() => setTarget(null)}
        onConfirm={async ({ reason }) => {
          try {
            await resolveShippingDispute(target.id, reason);
            onNotify?.('success', t('market.admin.shipping.resolved'));
            setTarget(null);
            list.reload();
          } catch (error) {
            onNotify?.('error', errorText(error));
          }
        }}
      />
    </AdminPage>
  );
}

export default ShippingDisputeScreen;
