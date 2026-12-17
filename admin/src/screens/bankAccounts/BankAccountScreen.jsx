import { useState } from 'react';
import StatusBadge from '@shared/components/common/StatusBadge';
import { useLanguage } from '@shared/hooks/useLanguage';
import { toHolderName } from '@shared/services/bankAccountService';
import { formatDateTime, statusTone } from '@shared/utils/status';
import { BANK_ACCOUNT_STATUSES, getBankAccounts, rejectBankAccount, verifyBankAccount } from '../../services/platformService';
import AdminPage from '../components/AdminPage';
import { ListState, Pager, ReasonDialog, StatusTabs, useErrorText } from '../components/AdminParts';
import { useAdminList } from '../components/useAdminList';

/**
 * /admin/bank-accounts — Tài chính nền tảng xác minh tài khoản ngân hàng nhận tiền.
 * Shop: đối chiếu tên chủ tài khoản với họ tên CCCD / hồ sơ thuế đã duyệt (expectedHolderNames).
 * Người mua: tài khoản nhận hoàn tiền đơn COD. PENDING -> Xác minh (VERIFIED) / Từ chối (REJECTED, bắt buộc lý do).
 */
function BankAccountScreen({ onNotify }) {
  const { t, language } = useLanguage();
  const errorText = useErrorText();
  const [status, setStatus] = useState('PENDING');
  const list = useAdminList(getBankAccounts, { status });
  const [target, setTarget] = useState(null); // { account, action: 'verify' | 'reject' }

  const confirm = async ({ reason }) => {
    try {
      if (target.action === 'verify') await verifyBankAccount(target.account, reason);
      else await rejectBankAccount(target.account, reason);
      onNotify?.('success', t('bank.admin.done'));
      setTarget(null);
      list.reload();
    } catch (error) {
      onNotify?.('error', errorText(error));
    }
  };

  return (
    <AdminPage title={t('bank.admin.title')} subtitle={t('bank.admin.subtitle')}>
      <StatusTabs value={status} options={BANK_ACCOUNT_STATUSES} onChange={setStatus} labelPrefix="bank.status" allLabel={t('orders.tabs.all')} />
      <section className="account-card admin-card">
        <ListState status={list.status} onRetry={list.reload} />
        {list.status === 'success' && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('bank.admin.owner')}</th>
                  <th>{t('bank.admin.account')}</th>
                  <th>{t('bank.admin.expected')}</th>
                  <th>{t('seller.orders.columns.status')}</th>
                  <th>{t('bank.admin.updatedAt')}</th>
                  <th className="actions" />
                </tr>
              </thead>
              <tbody>
                {list.items.map((a) => {
                  const expected = a.expectedHolderNames ?? [];
                  const matches = expected.some((name) => toHolderName(name) === a.accountHolder);
                  return (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.ownerName || '—'}</strong>
                        <span className="cell-sub">{t(`bank.admin.ownerType.${a.ownerType}`)}</span>
                      </td>
                      <td>
                        <strong>{a.bankName || a.bankCode}</strong>
                        <span className="cell-sub">{a.accountNumber}</span>
                        <span className="cell-sub">{a.accountHolder}</span>
                      </td>
                      <td>
                        {a.ownerType !== 'SHOP' ? '—' : expected.length === 0 ? (
                          <span className="cell-sub">{t('bank.admin.noExpected')}</span>
                        ) : (
                          <>
                            {expected.map((name) => <span key={name} className="cell-sub">{name}</span>)}
                            <StatusBadge tone={matches ? 'success' : 'danger'}>{t(matches ? 'bank.admin.match' : 'bank.admin.mismatch')}</StatusBadge>
                          </>
                        )}
                      </td>
                      <td>
                        <StatusBadge tone={statusTone(a.status)}>{t(`bank.status.${a.status}`)}</StatusBadge>
                        {a.reviewNote && <span className="cell-sub">{a.reviewNote}</span>}
                      </td>
                      <td>{formatDateTime(a.updatedAt, language)}</td>
                      <td className="actions">
                        {a.status === 'PENDING' && (
                          <>
                            <button type="button" className="text-btn" onClick={() => setTarget({ account: a, action: 'verify' })}>{t('bank.admin.verify')}</button>{' '}
                            <button type="button" className="text-btn" onClick={() => setTarget({ account: a, action: 'reject' })}>{t('bank.admin.reject')}</button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {list.items.length === 0 && <tr><td colSpan={6} className="admin-table__empty">{t('market.admin.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={list.page} hasMore={list.hasMore} onChange={list.setPage} />
      </section>
      <ReasonDialog
        open={target !== null}
        title={target ? `${t(`bank.admin.${target.action}`)} — ${target.account.ownerName || ''}` : ''}
        description={target ? [
          `${target.account.bankName || target.account.bankCode} ${target.account.accountNumber} · ${target.account.accountHolder}`,
          target.action === 'verify' ? t('bank.admin.verifyText') : '',
        ].filter(Boolean).join(' — ') : ''}
        confirmLabel={target ? t(`bank.admin.${target.action}`) : ''}
        danger={target?.action === 'reject'}
        requireReason={target?.action === 'reject'}
        onClose={() => setTarget(null)}
        onConfirm={confirm}
      />
    </AdminPage>
  );
}

export default BankAccountScreen;
