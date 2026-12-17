import { useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '@shared/components/common/Button';
import Dialog from '@shared/components/common/Dialog';
import Icon from '@shared/components/common/Icon';
import Input from '@shared/components/common/Input';
import StatusBadge from '@shared/components/common/StatusBadge';
import Textarea from '@shared/components/common/Textarea';
import { useLanguage } from '@shared/hooks/useLanguage';
import { COD_STATUSES, confirmCodCollected, failCodCollection, getCodCollection, getCodCollections, reconcileCodCollection } from '../../services/platformService';
import { formatPrice } from '@shared/utils/format';
import { formatDateTime, statusTone } from '@shared/utils/status';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, StatusTabs, useErrorText } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';

const EMPTY_FORM = { amount: '', reference: '', note: '', reason: '' };

/**
 * /cod — Thu hộ COD của mọi shop.
 *   Vận hành (platform.cod.collect): xác nhận đã thu (đơn đã được hãng báo giao) / thu thất bại.
 *   Tài chính (platform.cod.reconcile): đối soát khoản đã thu. Đối soát KHÔNG ghi sổ cho shop —
 *   tiền chỉ được giải ngân một lần bởi hệ thống khi đơn hoàn tất và hết hạn khiếu nại.
 * Thiếu quyền -> Backend trả 403 và màn hình báo "không có quyền".
 */
function CodOperationsScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const [status, setStatus] = useState('AWAITING_COLLECTION');
  const list = useAdminList(getCodCollections, { status });
  const [dialog, setDialog] = useState(null); // { type: collect|fail|reconcile|detail, item, detail? }
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const open = async (type, item) => {
    setForm({ ...EMPTY_FORM, amount: String(item.expectedAmountMinor) });
    setDialog({ type, item });
    if (type === 'detail') {
      try {
        const detail = await getCodCollection(item.id);
        setDialog((d) => (d?.item.id === item.id ? { ...d, detail } : d));
      } catch (error) {
        onNotify?.('error', errorText(error));
        setDialog(null);
      }
    }
  };

  const submit = async () => {
    const { type, item } = dialog;
    setBusy(true);
    try {
      if (type === 'collect') await confirmCodCollected(item.id, { amountCollectedMinor: form.amount, collectionReference: form.reference, note: form.note });
      if (type === 'fail') await failCodCollection(item.id, form.reason);
      if (type === 'reconcile') await reconcileCodCollection(item.id, { reconciliationReference: form.reference, note: form.note });
      onNotify?.('success', t(`market.admin.cod.toast.${type}`));
      setDialog(null);
      list.reload();
    } catch (error) {
      onNotify?.('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const type = dialog?.type;
  const valid = type === 'collect' ? form.amount && form.reference.trim() : type === 'fail' ? form.reason.trim() : type === 'reconcile' ? form.reference.trim() : true;

  return (
    <AdminPage title={t('market.admin.cod.title')} subtitle={t('market.admin.cod.subtitle')}>
      <p className="admin-note" role="note">
        <Icon name="info" size={18} />
        <span>{t('market.admin.cod.note')}</span>
      </p>
      <StatusTabs value={status} options={COD_STATUSES} onChange={setStatus} labelPrefix="seller.codStatus" allLabel={t('orders.tabs.all')} />
      <section className="account-card admin-card">
        <ListState status={list.status} onRetry={list.reload} />
        {list.status === 'success' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('seller.orders.columns.code')}</th>
                  <th className="num">{t('seller.cod.expected')}</th>
                  <th className="num">{t('seller.cod.collected')}</th>
                  <th>{t('seller.cod.orderStatus')}</th>
                  <th>{t('seller.cod.codStatus')}</th>
                  <th>{t('market.finance.columns.createdAt')}</th>
                  <th className="actions" />
                </tr>
              </thead>
              <tbody>
                {list.items.map((c) => {
                  const delivered = ['DELIVERED', 'COMPLETED'].includes(c.shopOrderStatus);
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/orders/${c.orderId}`} className="account-link"><strong>{c.shopOrderNumber}</strong></Link>
                        <span className="cell-sub">{c.orderNumber}</span>
                      </td>
                      <td className="num">{formatPrice(c.expectedAmountMinor, language)}</td>
                      <td className="num">{c.collectedAmountMinor != null ? formatPrice(c.collectedAmountMinor, language) : '—'}</td>
                      <td>{c.shopOrderStatus ? t(`shopOrderStatus.${c.shopOrderStatus}`, { defaultValue: c.shopOrderStatus }) : '—'}</td>
                      <td><StatusBadge tone={statusTone(c.status)}>{t(`seller.codStatus.${c.status}`)}</StatusBadge></td>
                      <td>{formatDateTime(c.updatedAt, language)}</td>
                      <td className="actions">
                        {['AWAITING_COLLECTION', 'COLLECTION_FAILED'].includes(c.status) && (
                          <button type="button" className="text-btn" disabled={!delivered} title={delivered ? undefined : t('market.admin.cod.notDelivered')} onClick={() => open('collect', c)}>
                            {t('market.admin.cod.actions.collect')}
                          </button>
                        )}{' '}
                        {c.status === 'AWAITING_COLLECTION' && (
                          <button type="button" className="text-btn text-btn--danger" onClick={() => open('fail', c)}>{t('market.admin.cod.actions.fail')}</button>
                        )}
                        {c.status === 'COLLECTED' && (
                          <button type="button" className="text-btn" onClick={() => open('reconcile', c)}>{t('market.admin.cod.actions.reconcile')}</button>
                        )}{' '}
                        <button type="button" className="text-btn" onClick={() => open('detail', c)}>{t('seller.cod.actions.history')}</button>
                      </td>
                    </tr>
                  );
                })}
                {list.items.length === 0 && <tr><td colSpan={7} className="admin-table__empty">{t('market.admin.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
      </section>

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        size="sm"
        title={type ? t(`market.admin.cod.dialogs.${type}`) : ''}
        description={dialog ? `${dialog.item.shopOrderNumber} · ${formatPrice(dialog.item.expectedAmountMinor, language)}` : undefined}
        footer={
          type === 'detail' ? (
            <Button variant="ghost" onClick={() => setDialog(null)}>{t('common.close')}</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
              <Button className={type === 'fail' ? 'btn--danger' : undefined} disabled={busy || !valid} onClick={submit}>
                {busy ? t('common.loading') : t(`market.admin.cod.actions.${type}`)}
              </Button>
            </>
          )
        }
      >
        {type === 'collect' && (
          <>
            <Input label={t('market.admin.cod.amount')} inputMode="numeric" value={form.amount} hint={t('market.admin.cod.amountHint')} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/\D/g, '') })} />
            <Input label={t('seller.cod.reference')} value={form.reference} maxLength={160} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            <Input label={t('seller.inventory.note')} value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </>
        )}
        {type === 'fail' && <Textarea label={t('seller.cod.failReason')} value={form.reason} rows={3} maxLength={500} onChange={(e) => setForm({ ...form, reason: e.target.value })} />}
        {type === 'reconcile' && (
          <>
            <p className="account-muted">{t('market.admin.cod.reconcileText')}</p>
            <Input label={t('seller.cod.reconcileRef')} value={form.reference} maxLength={160} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            <Input label={t('seller.inventory.note')} value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </>
        )}
        {type === 'detail' &&
          (!dialog.detail ? (
            <div className="account-skeleton" />
          ) : (
            <ol className="timeline">
              {[...dialog.detail.events].reverse().map((e) => (
                <li key={e.id} className="timeline__item">
                  <p className="timeline__title">{t(`seller.codStatus.${e.toStatus}`)}</p>
                  <p className="account-muted">{e.actorUserId ? t('market.admin.cod.byStaff') : t('market.admin.cod.bySystem')}{(e.reference || e.reason) && ` · ${e.reference ?? e.reason}`}</p>
                  <time className="timeline__time">{formatDateTime(e.occurredAt, language)}</time>
                </li>
              ))}
            </ol>
          ))}
      </Dialog>
    </AdminPage>
  );
}

export default CodOperationsScreen;
