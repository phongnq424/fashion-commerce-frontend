import { useCallback, useEffect, useState } from 'react';
import Button from '../../../components/common/Button';
import Dialog from '../../../components/common/Dialog';
import EmptyState from '../../../components/common/EmptyState';
import Icon from '../../../components/common/Icon';
import Input from '../../../components/common/Input';
import Select from '../../../components/common/FieldSelect';
import StatusBadge from '../../../components/common/StatusBadge';
import { useLanguage } from '../../../hooks/useLanguage';
import { useSeller } from '../../../hooks/useSeller';
import {
  createVoucher,
  getVouchers,
  setVoucherActive,
  updateVoucher,
  VOUCHER_APPLIES_TO,
  VOUCHER_DISCOUNT_TYPES,
} from '../../../services/seller/voucherService';
import { formatPrice } from '../../../utils/format';
import { formatDateTime } from '../../../utils/status';
import RequireShop from '../components/RequireShop';
import SellerPage from '../components/SellerPage';

// ISO -> giá trị cho <input type="datetime-local">
const toLocalInput = (iso) => {
  const date = iso ? new Date(iso) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const emptyForm = () => ({
  code: '',
  name: '',
  description: '',
  appliesTo: 'ORDER',
  discountType: 'PERCENT',
  percent: '10',
  amountMinor: '',
  maxDiscountMinor: '',
  minSpendMinor: '0',
  usageLimit: '100',
  perUserLimit: '1',
  startsAt: toLocalInput(),
  endsAt: toLocalInput(new Date(Date.now() + 30 * 86400000).toISOString()),
  active: true,
});

const fromVoucher = (v) => ({
  code: v.code,
  name: v.name,
  description: v.description ?? '',
  appliesTo: v.appliesTo,
  discountType: v.discountType,
  percent: v.discountRateBp ? String(v.discountRateBp / 100) : '',
  amountMinor: v.discountAmountMinor ? String(v.discountAmountMinor) : '',
  maxDiscountMinor: v.maxDiscountMinor ? String(v.maxDiscountMinor) : '',
  minSpendMinor: String(v.minSpendMinor ?? 0),
  usageLimit: String(v.usageLimit),
  perUserLimit: String(v.perUserLimit),
  startsAt: toLocalInput(v.startsAt),
  endsAt: toLocalInput(v.endsAt),
  active: v.active,
});

const E = 'market.vouchers.errors.';
const isBlank = (value) => value === '' || value === null || value === undefined;
const isInt = (value) => /^\d+$/.test(String(value).trim());
const validDate = (value) => Boolean(value) && !Number.isNaN(new Date(value).getTime());

// Kiểm tra trước khi gửi, khớp với ràng buộc của Backend (CreateVoucherRequest + validateDefinition).
// Trả về { ô: [khóa i18n, tham số] }.
function validate(form, isNew, voucher) {
  const errors = {};
  if (isNew && !/^[A-Za-z0-9_-]{1,60}$/.test(form.code.trim())) errors.code = [`${E}code`];
  if (!form.name.trim()) errors.name = [`${E}required`];

  if (form.discountType === 'PERCENT') {
    const percent = Number(form.percent);
    if (isBlank(form.percent) || !(percent > 0 && percent <= 100) || !/^\d+(\.\d{1,2})?$/.test(String(form.percent).trim())) errors.percent = [`${E}percent`];
  } else if (isBlank(form.amountMinor) || !isInt(form.amountMinor) || Number(form.amountMinor) <= 0) {
    errors.amountMinor = [isBlank(form.amountMinor) ? `${E}required` : isInt(form.amountMinor) ? `${E}positive` : `${E}integer`];
  }
  if (!isBlank(form.maxDiscountMinor) && (!isInt(form.maxDiscountMinor) || Number(form.maxDiscountMinor) <= 0)) {
    errors.maxDiscountMinor = [`${E}maxDiscount`];
  }
  if (!isBlank(form.minSpendMinor) && !isInt(form.minSpendMinor)) errors.minSpendMinor = [`${E}nonNegativeInt`];

  for (const key of ['usageLimit', 'perUserLimit']) {
    if (isBlank(form[key])) errors[key] = [`${E}required`];
    else if (!isInt(form[key])) errors[key] = [`${E}integer`];
    else if (Number(form[key]) <= 0) errors[key] = [`${E}positive`];
  }
  if (!errors.usageLimit && voucher && Number(form.usageLimit) < voucher.usedCount) {
    errors.usageLimit = [`${E}usageBelowUsed`, { used: voucher.usedCount }];
  }

  if (!validDate(form.startsAt)) errors.startsAt = [`${E}date`];
  if (!validDate(form.endsAt)) errors.endsAt = [`${E}date`];
  else if (!errors.startsAt && !(new Date(form.endsAt) > new Date(form.startsAt))) errors.endsAt = [`${E}window`];
  return errors;
}

// Lỗi Backend -> lỗi ở đúng ô + câu tóm tắt, để người dùng biết sửa chỗ nào.
const SERVER_FIELD = {
  code: 'code',
  name: 'name',
  description: 'description',
  discountRateBp: 'percent',
  discountAmountMinor: 'amountMinor',
  maxDiscountMinor: 'maxDiscountMinor',
  minSpendMinor: 'minSpendMinor',
  usageLimit: 'usageLimit',
  perUserLimit: 'perUserLimit',
  startsAt: 'startsAt',
  endsAt: 'endsAt',
  appliesTo: 'appliesTo',
  discountType: 'discountType',
};

function serverRule(field, rule) {
  if (field === 'percent') return [`${E}percent`];
  if (field === 'code') return [`${E}code`];
  if (field === 'maxDiscountMinor') return [`${E}maxDiscount`];
  if (field === 'minSpendMinor') return [`${E}nonNegativeInt`];
  if (rule === 'NotBlank' || rule === 'NotNull') return [`${E}required`];
  if (rule === 'Size') return [`${E}tooLong`];
  if (rule === 'TypeMismatch') return [`${E}integer`];
  if (rule === 'Positive' || rule === 'Min') return [`${E}positive`];
  return [`${E}invalid`];
}

function serverErrors(error, form, voucher) {
  const fields = {};
  let summary = [`${E}fixFields`];
  switch (error?.code) {
    case 'VOUCHER_CODE_EXISTS':
    case 'VOUCHER_CODE_DUPLICATED':
      fields.code = [`${E}codeTaken`, { code: form.code.trim().toUpperCase() }];
      break;
    case 'VOUCHER_WINDOW_INVALID':
      fields.endsAt = [`${E}window`];
      break;
    case 'VOUCHER_DISCOUNT_INVALID':
      if (form.discountType === 'PERCENT') fields.percent = [`${E}percent`];
      else fields.amountMinor = [`${E}positive`];
      if (!isBlank(form.maxDiscountMinor)) fields.maxDiscountMinor = [`${E}maxDiscount`];
      break;
    case 'VOUCHER_USAGE_LIMIT_INVALID':
      fields.usageLimit = [`${E}usageBelowUsed`, { used: voucher?.usedCount ?? 0 }];
      break;
    case 'REQUEST_INVALID':
      for (const item of error.fieldErrors ?? []) {
        const key = SERVER_FIELD[item.field];
        if (key && !fields[key]) fields[key] = serverRule(key, item.code);
      }
      if (!Object.keys(fields).length) summary = [`${E}invalidData`];
      break;
    case 'VOUCHER_VERSION_CONFLICT':
    case 'VOUCHER_NOT_FOUND':
      summary = [`market.errors.${error.code}`];
      break;
    case 'ACCESS_DENIED':
      summary = [`${E}denied`];
      break;
    case 'BACKEND_UNREACHABLE':
      summary = [`${E}network`];
      break;
    default:
      summary = [`${E}unknown`, { code: error?.code ?? error?.name ?? 'UNKNOWN' }];
  }
  return { fields, summary };
}

function VoucherDialog({ open, voucher, onClose, onSubmit }) {
  const { t } = useLanguage();
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [saving, setSaving] = useState(false);
  const isNew = !voucher;

  useEffect(() => {
    if (open) {
      setForm(voucher ? fromVoucher(voucher) : emptyForm());
      setErrors({});
      setSummary(null);
    }
  }, [open, voucher]);

  // Sửa ô nào thì xóa lỗi của ô đó
  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };
  const submit = async () => {
    const next = validate(form, isNew, voucher);
    setErrors(next);
    setSummary(Object.keys(next).length ? [`${E}fixFields`] : null);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await onSubmit(form);
    } catch (error) {
      const result = serverErrors(error, form, voucher);
      setErrors(result.fields);
      setSummary(result.summary);
    } finally {
      setSaving(false);
    }
  };
  const err = (key) => (errors[key] ? t(errors[key][0], errors[key][1]) : undefined);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={isNew ? t('market.vouchers.create') : t('market.vouchers.edit', { code: voucher.code })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={submit} disabled={saving}>{saving ? t('common.loading') : t('common.save')}</Button>
        </>
      }
    >
      <div className="seller-form">
        {summary && (
          <p className="seller-note seller-note--warning" role="alert">
            <Icon name="alert" size={18} />
            <span>{t(summary[0], summary[1])}</span>
          </p>
        )}
        <div className="seller-form__row">
          <Input label={t('market.vouchers.fields.code')} value={form.code} disabled={!isNew} maxLength={60} onChange={(e) => set('code')(e.target.value.toUpperCase())} error={err('code')} />
          <Input label={t('market.vouchers.fields.name')} value={form.name} maxLength={160} onChange={(e) => set('name')(e.target.value)} error={err('name')} />
        </div>
        <Input label={t('market.vouchers.fields.description')} value={form.description} maxLength={500} onChange={(e) => set('description')(e.target.value)} error={err('description')} />
        <div className="seller-form__row">
          <Select label={t('market.vouchers.fields.appliesTo')} value={form.appliesTo} onChange={set('appliesTo')} options={VOUCHER_APPLIES_TO.map((id) => ({ id, name: t(`market.vouchers.appliesTo.${id}`) }))} />
          <Select label={t('market.vouchers.fields.discountType')} value={form.discountType} onChange={set('discountType')} options={VOUCHER_DISCOUNT_TYPES.map((id) => ({ id, name: t(`market.vouchers.discountType.${id}`) }))} />
        </div>
        <div className="seller-form__row">
          {form.discountType === 'PERCENT' ? (
            <Input label={t('market.vouchers.fields.percent')} type="number" min="1" max="100" step="0.5" value={form.percent} onChange={(e) => set('percent')(e.target.value)} error={err('percent')} />
          ) : (
            <Input label={t('market.vouchers.fields.amount')} type="number" min="1" value={form.amountMinor} onChange={(e) => set('amountMinor')(e.target.value)} error={err('amountMinor')} />
          )}
          <Input label={t('market.vouchers.fields.maxDiscount')} type="number" min="0" value={form.maxDiscountMinor} onChange={(e) => set('maxDiscountMinor')(e.target.value)} error={err('maxDiscountMinor')} hint={errors.maxDiscountMinor ? undefined : t('market.vouchers.hints.maxDiscount')} />
          <Input label={t('market.vouchers.fields.minSpend')} type="number" min="0" value={form.minSpendMinor} onChange={(e) => set('minSpendMinor')(e.target.value)} error={err('minSpendMinor')} />
        </div>
        <div className="seller-form__row">
          <Input label={t('market.vouchers.fields.usageLimit')} type="number" min="1" value={form.usageLimit} onChange={(e) => set('usageLimit')(e.target.value)} error={err('usageLimit')} />
          <Input label={t('market.vouchers.fields.perUserLimit')} type="number" min="1" value={form.perUserLimit} onChange={(e) => set('perUserLimit')(e.target.value)} error={err('perUserLimit')} />
        </div>
        <div className="seller-form__row">
          <Input label={t('market.vouchers.fields.startsAt')} type="datetime-local" value={form.startsAt} onChange={(e) => set('startsAt')(e.target.value)} error={err('startsAt')} />
          <Input label={t('market.vouchers.fields.endsAt')} type="datetime-local" value={form.endsAt} onChange={(e) => set('endsAt')(e.target.value)} error={err('endsAt')} />
        </div>
        {isNew && (
          <label className="check-row">
            <input type="checkbox" checked={form.active} onChange={(e) => set('active')(e.target.checked)} />
            {t('market.vouchers.fields.activeNow')}
          </label>
        )}
      </div>
    </Dialog>
  );
}

function VoucherTable({ shopId, onNotify }) {
  const { t, language } = useLanguage();
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading');
  const [editing, setEditing] = useState(null); // null | 'new' | VoucherResponse
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems((await getVouchers(shopId)).items ?? []);
      setStatus('success');
    } catch (error) {
      console.error(error);
      setStatus('error');
    }
  }, [shopId]);

  useEffect(() => {
    load();
  }, [load]);

  const errorText = (error) => t(`market.errors.${error?.code}`, { defaultValue: t('account.actionError') });

  // Lỗi khi lưu được ném lại cho hộp thoại, để hộp thoại báo đúng ô cần sửa (không đóng hộp thoại).
  const handleSubmit = async (form) => {
    if (editing === 'new') await createVoucher(shopId, form);
    else await updateVoucher(shopId, editing, form);
    onNotify?.('success', t('market.vouchers.saved'));
    setEditing(null);
    load();
  };

  const toggle = async (voucher) => {
    setBusyId(voucher.id);
    try {
      await setVoucherActive(shopId, voucher, !voucher.active);
      await load();
    } catch (error) {
      onNotify?.('error', errorText(error));
    } finally {
      setBusyId(null);
    }
  };

  const discountText = (v) =>
    v.discountType === 'PERCENT'
      ? `${(v.discountRateBp ?? 0) / 100}%${v.maxDiscountMinor ? ` (≤ ${formatPrice(v.maxDiscountMinor, language)})` : ''}`
      : formatPrice(v.discountAmountMinor ?? 0, language);

  return (
    <>
      <section className="account-card seller-card">
        <div className="seller-toolbar">
          <span className="seller-toolbar__count">{t('market.vouchers.count', { count: items.length })}</span>
          <Button size="sm" onClick={() => setEditing('new')}>
            <Icon name="plus" size={16} />
            {t('market.vouchers.create')}
          </Button>
        </div>
        {status === 'loading' && <div className="account-skeleton" />}
        {status === 'error' && <EmptyState tone="error" icon="alert" title={t('account.loadError')} action={<Button variant="secondary" onClick={load}>{t('common.retry')}</Button>} />}
        {status === 'success' && (
          <div className="seller-table-wrap">
            <table className="seller-table">
              <thead>
                <tr>
                  <th>{t('market.vouchers.fields.code')}</th>
                  <th>{t('market.vouchers.fields.appliesTo')}</th>
                  <th>{t('market.vouchers.columns.discount')}</th>
                  <th className="num">{t('market.vouchers.fields.minSpend')}</th>
                  <th className="num">{t('market.vouchers.columns.used')}</th>
                  <th>{t('market.vouchers.columns.window')}</th>
                  <th>{t('seller.orders.columns.status')}</th>
                  <th className="actions">{t('seller.products.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <strong>{v.code}</strong>
                      <span className="cell-sub">{v.name}</span>
                    </td>
                    <td>{t(`market.vouchers.appliesTo.${v.appliesTo}`)}</td>
                    <td>{discountText(v)}</td>
                    <td className="num">{formatPrice(v.minSpendMinor, language)}</td>
                    <td className="num">
                      {v.usedCount}/{v.usageLimit}
                    </td>
                    <td>
                      {formatDateTime(v.startsAt, language)}
                      <span className="cell-sub">→ {formatDateTime(v.endsAt, language)}</span>
                    </td>
                    <td>
                      <StatusBadge tone={v.active ? 'success' : 'muted'}>{t(v.active ? 'market.vouchers.active' : 'market.vouchers.inactive')}</StatusBadge>
                    </td>
                    <td className="actions">
                      <button type="button" className="text-btn" onClick={() => setEditing(v)}>{t('common.edit')}</button>{' '}
                      <button type="button" className="text-btn" disabled={busyId === v.id} onClick={() => toggle(v)}>
                        {t(v.active ? 'market.vouchers.deactivate' : 'market.vouchers.activate')}
                      </button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={8} className="seller-table__empty">{t('market.vouchers.empty')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <VoucherDialog open={editing !== null} voucher={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSubmit={handleSubmit} />
    </>
  );
}

/** /seller/vouchers — Mã giảm giá của shop (áp dụng cho đơn hàng hoặc phí vận chuyển khi khách thanh toán). */
function VoucherScreen({ onNotify }) {
  const { t } = useLanguage();
  const { shopId } = useSeller();
  return (
    <SellerPage title={t('market.vouchers.title')} subtitle={t('market.vouchers.subtitle')}>
      <RequireShop>
        <VoucherTable key={shopId} shopId={shopId} onNotify={onNotify} />
      </RequireShop>
    </SellerPage>
  );
}

export default VoucherScreen;
