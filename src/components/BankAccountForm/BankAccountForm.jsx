import { useEffect, useState } from 'react';
import Button from '../common/Button';
import Icon from '../common/Icon';
import Input from '../common/Input';
import Select from '../common/Select';
import StatusBadge from '../common/StatusBadge';
import { useLanguage } from '../../hooks/useLanguage';
import { getBanks, maskAccount, toHolderName, validateBankAccount } from '../../services/bankAccountService';
import { statusTone } from '../../utils/status';
import './BankAccountForm.css';

/**
 * Tài khoản ngân hàng nhận tiền: xem tài khoản hiện tại (kèm trạng thái xác minh) và sửa.
 * - account: BankAccountResponse | null (chưa khai)
 * - onSave({ bankCode, accountNumber, accountHolder }) -> Promise (ném lỗi API để form hiện câu lỗi)
 * - canEdit: false -> chỉ xem
 * - holderHint: gợi ý riêng cho ô tên chủ tài khoản (vd. shop: phải trùng tên trên CCCD)
 * - compact: bỏ khung thẻ (dùng lồng trong thẻ khác)
 */
function BankAccountForm({ account, onSave, canEdit = true, holderHint, compact = false }) {
  const { t } = useLanguage();
  const [banks, setBanks] = useState([]);
  const [editing, setEditing] = useState(!account);
  const [form, setForm] = useState(() => fromAccount(account));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getBanks()
      .then((list) => active && setBanks(list.map((bank) => ({ id: bank.code, name: `${bank.name} (${bank.code})` }))))
      .catch(() => active && setBanks([]));
    return () => {
      active = false;
    };
  }, []);

  const startEdit = () => {
    setForm(fromAccount(account));
    setError('');
    setEditing(true);
  };

  // Không dùng <form>: thành phần này hay được đặt bên trong một form khác (vd. form trả hàng)
  const submit = async () => {
    const code = validateBankAccount(form);
    if (code) return setError(t(`market.errors.${code}`));
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, accountHolder: toHolderName(form.accountHolder) });
      setEditing(false);
    } catch (apiError) {
      setError(t(`market.errors.${apiError?.code}`, { defaultValue: t('account.actionError') }));
    } finally {
      setSaving(false);
    }
  };

  const showForm = canEdit && (editing || !account);

  return (
    <div className={`bank-account ${compact ? 'bank-account--compact' : ''}`}>
      {account && !showForm && (
        <div className="bank-account__current">
          <div className="bank-account__lines">
            <p className="bank-account__bank">
              <Icon name="card" size={18} />
              <strong>{account.bankName || account.bankCode}</strong>
              <span className="bank-account__number">{account.accountNumber}</span>
            </p>
            <p className="bank-account__holder">{account.accountHolder}</p>
          </div>
          <StatusBadge tone={statusTone(account.status)}>{t(`bank.status.${account.status}`)}</StatusBadge>
          {canEdit && (
            <Button variant="outline" size="sm" onClick={startEdit}>
              {t('bank.edit')}
            </Button>
          )}
        </div>
      )}
      {account?.status === 'PENDING' && !showForm && <p className="account-muted bank-account__note">{t('bank.pendingNote')}</p>}
      {account?.status === 'REJECTED' && !showForm && (
        <p className="field__error bank-account__note" role="alert">
          <Icon name="alert" size={16} />
          {t('bank.rejectedNote', { reason: account.reviewNote || '—' })}
        </p>
      )}
      {!account && !canEdit && <p className="account-muted">{t('bank.none')}</p>}

      {showForm && (
        <div className="bank-account__form" role="group" aria-label={t('bank.title')}>
          <Select
            label={t('bank.bank')}
            placeholder={t('bank.chooseBank')}
            options={banks}
            value={form.bankCode}
            onChange={(bankCode) => setForm({ ...form, bankCode })}
          />
          <Input
            label={t('bank.accountNumber')}
            inputMode="numeric"
            maxLength={24}
            value={form.accountNumber}
            hint={t('bank.accountNumberHint')}
            onChange={(e) => setForm({ ...form, accountNumber: e.target.value.replace(/[^\d\s]/g, '') })}
          />
          <Input
            label={t('bank.accountHolder')}
            maxLength={100}
            value={form.accountHolder}
            hint={holderHint ?? t('bank.accountHolderHint')}
            onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
            onBlur={() => setForm((current) => ({ ...current, accountHolder: toHolderName(current.accountHolder) }))}
          />
          {error && (
            <p className="field__error" role="alert">
              <Icon name="alert" size={16} />
              {error}
            </p>
          )}
          <p className="account-muted bank-account__note">{t('bank.reviewNote')}</p>
          <div className="bank-account__actions">
            {account && (
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
                {t('common.cancel')}
              </Button>
            )}
            <Button onClick={submit} disabled={saving}>
              {saving ? t('common.saving') : t('bank.save')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function fromAccount(account) {
  return {
    bankCode: account?.bankCode ?? '',
    accountNumber: account?.accountNumber ?? '',
    accountHolder: account?.accountHolder ?? '',
  };
}

/** Một dòng tóm tắt tài khoản (bảng / lệnh rút tiền): "Vietcombank ••••6789 · NGUYEN VAN A". */
export function BankAccountLine({ bankCode, bankName, accountNumber, accountHolder, full = false }) {
  if (!accountNumber) return null;
  return (
    <span className="bank-account-line">
      {bankName || bankCode} {full ? accountNumber : maskAccount(accountNumber)} · {accountHolder}
    </span>
  );
}

export default BankAccountForm;
