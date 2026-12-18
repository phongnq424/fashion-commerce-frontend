import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Dialog from '@shared/components/common/Dialog';
import Icon from '@shared/components/common/Icon';
import Input from '@shared/components/common/Input';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { getShop, getShopFinanceSettings, getShops, moderateShop, SHOP_STATUSES, updateShopFinanceSettings } from '../../services/platformService';
import { formatDateTime, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, ReasonDialog, StatusTabs, useErrorText } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';
import ShopDetailDialog from './ShopDetailDialog';

// Hành động hợp lệ theo trạng thái shop
const ACTIONS_BY_STATUS = { ACTIVE: ['SUSPEND', 'CLOSE'], SUSPENDED: ['REACTIVATE', 'CLOSE'], DRAFT: ['CLOSE'] };

function FeeDialog({ shop, onClose, onNotify }) {
  const { t } = useLanguage();
  const errorText = useErrorText();
  const [form, setForm] = useState({ percent: '', minimumPayoutMinor: '', version: null });
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    setLoadError(null);
    try {
      const settings = await getShopFinanceSettings(shop.id);
      setForm({
        percent: String(settings.platformFeeRateBp / 100),
        minimumPayoutMinor: String(settings.minimumPayoutMinor),
        version: settings.version,
      });
      setStatus('success');
    } catch (error) {
      console.error(error);
      setLoadError(error);
      setStatus('error');
    }
  }, [shop.id]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    try {
      const result = await updateShopFinanceSettings(shop.id, {
        platformFeeRateBp: Math.round(Number(form.percent) * 100),
        minimumPayoutMinor: Number(form.minimumPayoutMinor),
        expectedVersion: form.version,
      });
      setForm((current) => ({ ...current, version: result.version }));
      onNotify?.('success', t('market.admin.shops.feeSaved'));
      onClose();
    } catch (error) {
      onNotify?.('error', String(error?.code ?? '').includes('VERSION') ? t('market.admin.shops.feeVersionConflict') : errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(shop)}
      onClose={onClose}
      size="sm"
      title={t('market.admin.shops.feeTitle', { name: shop?.name })}
      description={t('market.admin.shops.feeHint')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button disabled={status !== 'success' || busy || !(Number(form.percent) >= 0 && Number(form.percent) <= 50) || !(Number(form.minimumPayoutMinor) > 0)} onClick={save}>{t('common.save')}</Button>
        </>
      }
    >
      {status === 'loading' && <div className="account-skeleton" />}
      {status === 'error' && (
        <div className="empty-state empty-state--error">
          <p>{loadError?.status === 403 ? t('market.admin.noPermission') : t('account.loadError')}</p>
          {loadError?.code && <p className="cell-sub">{loadError.code}</p>}
          <Button variant="secondary" size="sm" onClick={load}>{t('common.retry')}</Button>
        </div>
      )}
      {status === 'success' && (
        <>
          <Input label={t('market.admin.shops.feePercent')} type="number" min="0" max="50" step="0.1" value={form.percent} onChange={(e) => setForm((f) => ({ ...f, percent: e.target.value }))} />
          <Input label={t('market.admin.shops.minPayout')} type="number" min="1" value={form.minimumPayoutMinor} onChange={(e) => setForm((f) => ({ ...f, minimumPayoutMinor: e.target.value }))} />
        </>
      )}
    </Dialog>
  );
}

// ?shop=<id> (bấm từ báo cáo vi phạm / đơn hàng): chỉ hiện đúng shop đó
const loadShops = ({ shop, ...filters }) => (shop ? getShop(shop).then((row) => ({ items: [row], hasMore: false })) : getShops(filters));

/** /admin/shops — Danh sách shop trên sàn, tạm khoá / mở lại / đóng shop, chỉnh phí sàn. */
function ShopModerationScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const [params, setParams] = useSearchParams();
  const status = SHOP_STATUSES.includes(params.get('status')) ? params.get('status') : '';
  const focusId = params.get('shop') ?? '';
  const list = useAdminList(loadShops, focusId ? { shop: focusId } : { status });
  const [action, setAction] = useState(null); // { shop, action }
  const [feeShop, setFeeShop] = useState(null);
  const [detailShop, setDetailShop] = useState(null); // shop đang xem chi tiết

  const confirm = async ({ reason }) => {
    try {
      await moderateShop(action.shop.id, { action: action.action, reason });
      onNotify?.('success', t('market.admin.shops.done'));
      setAction(null);
      list.reload();
    } catch (error) {
      onNotify?.('error', errorText(error));
    }
  };

  return (
    <AdminPage title={t('market.admin.shops.title')} subtitle={t('market.admin.shops.subtitle')}>
      <StatusTabs value={status} options={SHOP_STATUSES} onChange={(v) => setParams(v ? { status: v } : {}, { replace: true })} labelPrefix="seller.shopStatus" allLabel={t('orders.tabs.all')} />
      <section className="account-card admin-card">
        {focusId && (
          <div className="admin-toolbar">
            <span className="admin-filter-chip">
              {list.items[0]?.name ?? '…'}
              <button type="button" aria-label={t('admin.platform.shopRef.clear')} onClick={() => setParams({}, { replace: true })}>
                <Icon name="close" size={14} />
              </button>
            </span>
          </div>
        )}
        <ListState status={list.status} onRetry={list.reload} />
        {list.status === 'success' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('market.admin.sellerReviews.shop')}</th>
                  <th>{t('seller.orders.columns.status')}</th>
                  <th>{t('market.admin.shops.activatedAt')}</th>
                  <th className="actions">{t('seller.products.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((shop) => (
                  <tr key={shop.id}>
                    <td>
                      <div className="shop-cell">
                        <span className="shop-cell__logo" aria-hidden="true">
                          {shop.logoUrl ? <img src={shop.logoUrl} alt="" loading="lazy" /> : <Icon name="store" size={18} />}
                        </span>
                        <div>
                          <button type="button" className="shop-name-link" onClick={() => setDetailShop(shop)}>{shop.name}</button>
                          <span className="cell-sub">/{shop.slug}</span>
                        </div>
                      </div>
                    </td>
                    <td><StatusBadge tone={statusTone(shop.status)}>{t(`seller.shopStatus.${shop.status}`, { defaultValue: shop.status })}</StatusBadge></td>
                    <td>{formatDateTime(shop.activatedAt, language)}{shop.suspendedAt && <span className="cell-sub">{t('market.admin.shops.suspendedAt')}: {formatDateTime(shop.suspendedAt, language)}</span>}</td>
                    <td className="actions">
                      <button type="button" className="text-btn" onClick={() => setDetailShop(shop)}>{t('market.admin.shops.view')}</button>{' '}
                      {(ACTIONS_BY_STATUS[shop.status] ?? []).map((a) => (
                        <button key={a} type="button" className="text-btn" onClick={() => setAction({ shop, action: a })}>{t(`market.admin.shops.actions.${a}`)}</button>
                      ))}{' '}
                      {shop.status === 'ACTIVE' && <button type="button" className="text-btn" onClick={() => setFeeShop(shop)}>{t('market.admin.shops.fee')}</button>}
                    </td>
                  </tr>
                ))}
                {list.items.length === 0 && <tr><td colSpan={4} className="admin-table__empty">{t('market.admin.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
      </section>

      <ReasonDialog
        open={action !== null}
        title={action ? t(`market.admin.shops.actions.${action.action}`) + ` — ${action.shop.name}` : ''}
        confirmLabel={action ? t(`market.admin.shops.actions.${action.action}`) : ''}
        danger={action?.action !== 'REACTIVATE'}
        onClose={() => setAction(null)}
        onConfirm={confirm}
      />
      {detailShop && (
        <ShopDetailDialog
          shopId={detailShop.id}
          actions={ACTIONS_BY_STATUS[detailShop.status] ?? []}
          onClose={() => setDetailShop(null)}
          onAction={(shop, a) => { setDetailShop(null); setAction({ shop, action: a }); }}
          onFee={(shop) => { setDetailShop(null); setFeeShop(shop); }}
        />
      )}
      {feeShop && <FeeDialog shop={feeShop} onClose={() => setFeeShop(null)} onNotify={onNotify} />}
    </AdminPage>
  );
}

export default ShopModerationScreen;
