import { useState } from 'react';
import Button from '@shared/components/common/Button';
import Dialog from '@shared/components/common/Dialog';
import Textarea from '@shared/components/common/Textarea';
import Input from '@shared/components/common/Input';
import BankAccountForm from '@shared/components/BankAccountForm/BankAccountForm';
import { useLanguage } from '@shared/hooks/useLanguage';
import { formatPrice } from '@shared/utils/format';
import { formatDateTime } from '@shared/utils/status';
import { getVietQrCases, getVietQrRefundAccount, resolveVietQrCase } from '../../services/platformService';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, useErrorText } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';

export default function VietQrCasesScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const [status, setStatus] = useState('OPEN');
  const [target, setTarget] = useState(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const [reference, setReference] = useState(''), [bank, setBank] = useState(null);
  const list = useAdminList(getVietQrCases, { status });
  const needsRefund = ['RETURN_REFUND_REQUIRED', 'CANCELLED_PAID_ORDER'].includes(target?.reason);
  const valid = note.trim().length >= 10 && (!needsRefund || (reference.trim().length >= 3 && bank?.caseId === target.id && bank?.data?.status === 'VERIFIED'));
  const open = async item => {
    setTarget(item); setNote(''); setReference(''); setBank({ caseId: item.id, loading: true });
    if (!['RETURN_REFUND_REQUIRED', 'CANCELLED_PAID_ORDER'].includes(item.reason)) return;
    try {
      const data = await getVietQrRefundAccount(item.id);
      setBank(current => current?.caseId === item.id ? { caseId: item.id, data } : current);
    } catch (error) { setBank(current => current?.caseId === item.id ? { caseId: item.id, error: errorText(error) } : current); }
  };
  const resolve = async () => {
    if (!target || !valid || busy) return;
    setBusy(true);
    try {
      await resolveVietQrCase(target.id, note, needsRefund ? reference : null);
      setTarget(null); list.reload();
      onNotify?.('success', t('vietqr.admin.saved'));
    } catch (error) { onNotify?.('error', errorText(error)); }
    finally { setBusy(false); }
  };
  return <AdminPage title={t('vietqr.admin.title')} subtitle={t('vietqr.admin.subtitle')}>
    <p className="admin-note">{t('vietqr.admin.note')}</p>
    <div className="account-tabs" role="tablist" aria-label={t('vietqr.admin.title')}>
      {['OPEN', 'RESOLVED'].map(value => <button type="button" role="tab" className="account-tabs__tab" key={value} aria-selected={status === value} onClick={() => setStatus(value)}>{t(value === 'OPEN' ? 'vietqr.admin.open' : 'vietqr.admin.resolved')}</button>)}
    </div>
    <section className="account-card admin-card">
      <ListState status={list.status} onRetry={list.reload} />
      {list.status === 'success' && <div className="admin-table-wrap"><table className="admin-table">
        <thead><tr><th>{t('vietqr.admin.order')}</th><th>{t('market.admin.reason')}</th><th>{t('vietqr.admin.amount')}</th><th>{t('vietqr.admin.reference')}</th><th>{t('vietqr.admin.time')}</th><th /></tr></thead>
        <tbody>{list.items.map(item => <tr key={item.id}>
          <td>{item.orderNumber || '—'}{item.shopOrderId && <span className="cell-sub">{item.shopOrderId}</span>}{item.environment && <span className="cell-sub">{item.environment === 'SANDBOX' ? 'Test' : 'Live'}</span>}</td>
          <td>{t(`vietqr.admin.reason.${item.reason}`, { defaultValue: item.reason })}</td>
          <td className="num">{formatPrice(item.amountMinor, language)}</td>
          <td>{item.reference || '—'}<span className="cell-sub">{item.bankAccount || '—'}</span></td>
          <td>{formatDateTime(item.createdAt, language)}</td>
          <td>{item.status === 'OPEN' ? <Button variant="outline" onClick={() => open(item)}>{t('vietqr.admin.resolve')}</Button> : item.resolutionNote}</td>
        </tr>)}{list.items.length === 0 && <tr><td colSpan={6}>{t('vietqr.admin.empty')}</td></tr>}</tbody>
      </table></div>}
      <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
    </section>
    <Dialog open={Boolean(target)} title={t('vietqr.admin.resolve')} description={t('vietqr.admin.note')} onClose={() => !busy && setTarget(null)} footer={<>
      <Button variant="ghost" disabled={busy} onClick={() => setTarget(null)}>{t('common.cancel')}</Button>
      <Button disabled={busy || !valid} onClick={resolve}>{t(busy ? 'common.saving' : 'common.save')}</Button>
    </>}>
      {needsRefund && <>
        <p><strong>{formatPrice(target.amountMinor, language)}</strong></p>
        <p>{t(target.environment === 'SANDBOX' ? 'vietqr.admin.testRefund' : 'vietqr.admin.refundInstruction')}</p>
        {bank?.loading && <p role="status">{t('common.loading')}</p>}
        {bank?.error && <p role="alert">{bank.error}</p>}
        {bank?.data && <BankAccountForm account={bank.data} canEdit={false} compact />}
        {bank?.data?.status !== 'VERIFIED' && !bank?.loading && <p>{t('bank.refund.notVerified')}</p>}
        <Input label={t('vietqr.admin.refundReference')} value={reference} maxLength={160} onChange={event => setReference(event.target.value)} />
      </>}
      <Textarea label={t('vietqr.admin.outcome')} value={note} rows={5} maxLength={2000} onChange={event => setNote(event.target.value)} />
    </Dialog>
  </AdminPage>;
}
