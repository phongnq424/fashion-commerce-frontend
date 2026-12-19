import { useCallback, useEffect, useState } from 'react';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import Input from '../../../components/common/Input';
import StatusBadge from '../../../components/common/StatusBadge';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import { downloadFinanceCsv, getOrderStatusReport, getSalesReport, getTopProducts } from '../../../services/seller/financeService';
import { formatPrice } from '../../../utils/format';
import { statusTone } from '../../../utils/status';
import './ReportsScreen.css';
import RequireShop from '../components/RequireShop';
import SellerPage from '../components/SellerPage';

const isoDate = (date) => date.toISOString().slice(0, 10);
const PRESETS = [7, 30, 90];
const presetPeriod = (days) => ({ from: isoDate(new Date(Date.now() - (days - 1) * 86400000)), to: isoDate(new Date()) });
const defaultPeriod = () => presetPeriod(30);

function ReportsPanel({ shopId, onNotify }) {
  const { t, language } = useLanguage();
  const price = (value) => formatPrice(value ?? 0, language);
  const [period, setPeriod] = useState(defaultPeriod);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const [sales, top, statuses] = await Promise.all([
        getSalesReport(shopId, period),
        getTopProducts(shopId, period, 10),
        getOrderStatusReport(shopId, period),
      ]);
      setData({ sales, top, statuses });
      setStatus('success');
    } catch (error) {
      console.error(error);
      setStatus(error?.status === 403 ? 'forbidden' : 'error');
    }
  }, [shopId, period]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = async () => {
    try {
      await downloadFinanceCsv(shopId, period);
    } catch (error) {
      onNotify?.('error', t(`market.errors.${error?.code}`, { defaultValue: t('account.actionError') }));
    }
  };

  const maxDaily = Math.max(1, ...(data?.sales.daily ?? []).map((d) => d.netRevenueMinor));
  const totalStatuses = Math.max(1, ...(data?.statuses ?? []).map((row) => row.count));
  const activePreset = PRESETS.find((days) => {
    const p = presetPeriod(days);
    return p.from === period.from && p.to === period.to;
  });

  return (
    <div className="reports">
      {/* Thanh công cụ: chọn nhanh 7/30/90 ngày, hoặc tự chọn ngày; xuất CSV bên phải */}
      <section className="account-card reports-toolbar">
        <div className="reports-toolbar__presets" role="group" aria-label={t('market.reports.period')}>
          {PRESETS.map((days) => (
            <button
              key={days}
              type="button"
              className="reports-preset"
              aria-pressed={activePreset === days}
              onClick={() => setPeriod(presetPeriod(days))}
            >
              {t('market.reports.lastDays', { count: days })}
            </button>
          ))}
        </div>
        <div className="reports-toolbar__dates">
          <Input label={t('market.reports.from')} type="date" value={period.from} max={period.to} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} />
          <Input label={t('market.reports.to')} type="date" value={period.to} min={period.from} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} />
        </div>
        <Button variant="outline" className="reports-toolbar__export" onClick={exportCsv}>
          <Icon name="arrowDown" size={16} />
          {t('market.reports.exportCsv')}
        </Button>
      </section>

      {status === 'loading' && <div className="account-skeleton" />}
      {status === 'forbidden' && <div className="account-card"><EmptyState icon="shield" title={t('market.seller.noPermission')} /></div>}
      {status === 'error' && <div className="account-card"><EmptyState tone="error" icon="alert" title={t('account.loadError')} action={<Button variant="secondary" onClick={load}>{t('common.retry')}</Button>} /></div>}

      {status === 'success' && (
        <>
          <div className="reports-grid">
            <ReportCard icon="wallet" title={t('market.reports.revenueTitle')}>
              <ul className="reports-kpis">
                {[
                  ['gross', data.sales.finance.grossSalesMinor, 'tag'],
                  ['fee', data.sales.finance.platformFeeMinor - data.sales.finance.feeReversedMinor, 'receipt'],
                  ['shipping', data.sales.finance.carrierFeeMinor ?? 0, 'truck'],
                  ['refunded', data.sales.finance.refundedMinor, 'swap'],
                  ['net', data.sales.finance.netRevenueMinor, 'wallet'],
                ].map(([id, value, icon]) => (
                  <Kpi key={id} icon={icon} value={price(value)} label={t(`market.reports.${id}`)} />
                ))}
              </ul>
            </ReportCard>
            <ReportCard
              icon="bag"
              title={t('market.reports.ordersTitle')}
              aside={<span className="reports-aov">{t('market.reports.aov', { value: price(data.sales.orders.averageCompletedOrderMinor) })}</span>}
            >
              <ul className="reports-kpis">
                {[
                  ['placed', data.sales.orders.placed, 'receipt'],
                  ['completed', data.sales.orders.completed, 'check'],
                  ['cancelled', data.sales.orders.cancelled, 'close'],
                  ['returned', data.sales.orders.returned, 'swap'],
                ].map(([id, value, icon]) => (
                  <Kpi key={id} icon={icon} value={value} label={t(`market.reports.orders.${id}`)} />
                ))}
              </ul>
            </ReportCard>
          </div>

          <ReportCard icon="clock" title={t('market.reports.daily')} flush>
            <div className="seller-table-wrap">
              <table className="seller-table">
                <thead>
                  <tr>
                    <th>{t('market.reports.date')}</th>
                    <th className="num">{t('market.reports.settledOrders')}</th>
                    <th className="num">{t('market.reports.gross')}</th>
                    <th className="num">{t('market.reports.fee')}</th>
                    <th className="num">{t('market.reports.shipping')}</th>
                    <th className="num">{t('market.reports.net')}</th>
                    <th className="reports-bar-col" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {data.sales.daily.map((d) => (
                    <tr key={d.date}>
                      <td>{new Date(d.date).toLocaleDateString(language)}</td>
                      <td className="num">{d.settledOrders}</td>
                      <td className="num">{price(d.grossSalesMinor)}</td>
                      <td className="num">{price(d.platformFeeMinor)}</td>
                      <td className="num">{price(d.carrierFeeMinor ?? 0)}</td>
                      <td className="num"><strong>{price(d.netRevenueMinor)}</strong></td>
                      <td aria-hidden="true">
                        <span className="reports-bar"><span style={{ width: `${Math.max(0, (d.netRevenueMinor / maxDaily) * 100)}%` }} /></span>
                      </td>
                    </tr>
                  ))}
                  {data.sales.daily.length === 0 && <tr><td colSpan={7}><ReportEmpty text={t('market.reports.empty')} /></td></tr>}
                </tbody>
              </table>
            </div>
          </ReportCard>

          <div className="reports-grid reports-grid--wide">
            <ReportCard icon="star" title={t('market.reports.topProducts')} flush>
              <div className="seller-table-wrap">
                <table className="seller-table">
                  <thead>
                    <tr>
                      <th>{t('seller.products.columns.product')}</th>
                      <th className="num">{t('market.reports.sold')}</th>
                      <th className="num">{t('market.reports.net')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top.map((p) => (
                      <tr key={p.productId}>
                        <td>{p.productName}{p.quantityReturned > 0 && <span className="cell-sub">{t('market.reports.returnedQty', { count: p.quantityReturned })}</span>}</td>
                        <td className="num">{p.quantitySold}</td>
                        <td className="num">{price(p.netItemRevenueMinor)}</td>
                      </tr>
                    ))}
                    {data.top.length === 0 && <tr><td colSpan={3}><ReportEmpty text={t('market.reports.empty')} /></td></tr>}
                  </tbody>
                </table>
              </div>
            </ReportCard>

            {/* Trạng thái đơn: mỗi dòng = huy hiệu + số đơn + thanh tỉ lệ (không dùng ô vuông -> không bị xuống dòng) */}
            <ReportCard icon="receipt" title={t('market.reports.orderStatuses')}>
              {data.statuses.length === 0 ? (
                <ReportEmpty text={t('market.reports.empty')} />
              ) : (
                <ul className="reports-statuses">
                  {data.statuses.map((row) => (
                    <li key={row.status} className="reports-status">
                      <StatusBadge tone={statusTone(row.status)}>{t(`shopOrderStatus.${row.status}`, { defaultValue: row.status })}</StatusBadge>
                      <strong className="reports-status__count">{row.count}</strong>
                      <span className="reports-bar reports-status__bar" aria-hidden="true">
                        <span style={{ width: `${(row.count / totalStatuses) * 100}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </ReportCard>
          </div>
        </>
      )}
    </div>
  );
}

function ReportCard({ icon, title, aside, flush = false, children }) {
  return (
    <section className={`account-card reports-card${flush ? ' reports-card--flush' : ''}`}>
      <header className="reports-card__head">
        <h2 className="account-card__title"><Icon name={icon} size={18} />{title}</h2>
        {aside}
      </header>
      <div className="reports-card__body">{children}</div>
    </section>
  );
}

function Kpi({ icon, value, label }) {
  return (
    <li className="reports-kpi">
      <span className="reports-kpi__icon"><Icon name={icon} size={16} /></span>
      <span className="reports-kpi__label">{label}</span>
      <strong className="reports-kpi__value">{value}</strong>
    </li>
  );
}

function ReportEmpty({ text }) {
  return (
    <p className="reports-empty">
      <Icon name="doc" size={20} />
      {text}
    </p>
  );
}

/** /seller/reports — Báo cáo doanh số (GET /shops/{id}/reports/*), xuất CSV đối soát. */
function ReportsScreen({ onNotify }) {
  const { t } = useLanguage();
  const { shopId } = useSeller();
  return (
    <SellerPage title={t('market.reports.title')} subtitle={t('market.reports.subtitle')}>
      <RequireShop>
        <ReportsPanel key={shopId} shopId={shopId} onNotify={onNotify} />
      </RequireShop>
    </SellerPage>
  );
}

export default ReportsScreen;
