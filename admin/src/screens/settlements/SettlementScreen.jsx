import { useState } from 'react';
import Button from '@shared/components/common/Button';
import Icon from '@shared/components/common/Icon';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { getSettlementReleases, runSettlementNow } from '../../services/platformService';
import { formatPrice } from '@shared/utils/format';
import { formatDateTime } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, ShopCell, useErrorText, useShopDirectory } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';

/**
 * /settlements — Giải ngân tiền COD / VietQR cho shop (chỉ xem + "Chạy kiểm tra ngay").
 * Hệ thống tự chạy định kỳ; mỗi đơn chỉ được giải ngân 1 lần khi: COD đã đối soát hoặc VietQR đã trả, vận đơn DELIVERED, đơn COMPLETED,
 * hết hạn khiếu nại hoặc khách đã xác nhận, không có trả hàng / tranh chấp đang mở.
 * MOCK / GHN_STAGING / MANUAL: app demo chỉ giao qua sandbox, nên giải ngân cộng doanh thu (trừ phí sàn) vào số dư.
 */
function SettlementScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const list = useAdminList(getSettlementReleases, {});
  const shops = useShopDirectory();
  const [running, setRunning] = useState(false);

  const runNow = async () => {
    setRunning(true);
    try {
      const result = await runSettlementNow();
      onNotify?.('success', t('market.admin.settlements.ran', result));
      list.reload();
    } catch (error) {
      onNotify?.('error', errorText(error));
    } finally {
      setRunning(false);
    }
  };

  return (
    <AdminPage
      title={t('market.admin.settlements.title')}
      subtitle={t('market.admin.settlements.subtitle')}
      actions={
        <Button variant="outline" disabled={running} onClick={runNow}>
          <Icon name="refresh" size={16} />
          {running ? t('common.loading') : t('market.admin.settlements.run')}
        </Button>
      }
    >
      <p className="admin-note" role="note">
        <Icon name="info" size={18} />
        <span>{t('seller.cod.releases.text')}</span>
      </p>
      <section className="account-card admin-card">
        <ListState status={list.status} onRetry={list.reload} />
        {list.status === 'success' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('seller.cod.releases.columns.order')}</th>
                  <th>{t('market.admin.sellerReviews.shop')}</th>
                  <th className="num">{t('seller.cod.releases.columns.collected')}</th>
                  <th className="num">{t('seller.cod.releases.columns.refunded')}</th>
                  <th className="num">{t('seller.cod.releases.columns.net')}</th>
                  <th>{t('seller.cod.releases.columns.reason')}</th>
                  <th>{t('seller.cod.releases.columns.ledger')}</th>
                  <th>{t('seller.cod.releases.columns.at')}</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.shopOrderNumber}</strong><span className="cell-sub">{r.providerMode}</span></td>
                    <td><ShopCell shopId={r.shopId} shops={shops} compact /></td>
                    <td className="num">{formatPrice(r.collectedMinor, language)}</td>
                    <td className="num">{r.refundedMinor > 0 ? `−${formatPrice(r.refundedMinor, language)}` : '—'}</td>
                    <td className="num"><strong>{formatPrice(r.netMinor, language)}</strong></td>
                    <td>{t(`seller.cod.releases.reasons.${r.releaseReason}`, { defaultValue: r.releaseReason })}</td>
                    <td><StatusBadge tone={r.ledgerMode === 'LEDGER' ? 'success' : 'muted'}>{t(`seller.cod.releases.ledger.${r.ledgerMode}`, { defaultValue: r.ledgerMode })}</StatusBadge></td>
                    <td>{formatDateTime(r.releasedAt, language)}</td>
                  </tr>
                ))}
                {list.items.length === 0 && <tr><td colSpan={8} className="admin-table__empty">{t('seller.cod.releases.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
      </section>
    </AdminPage>
  );
}

export default SettlementScreen;
