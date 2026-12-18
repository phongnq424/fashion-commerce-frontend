import { useState } from 'react';
import Button from '../../../../components/common/Button';
import Dialog from '../../../../components/common/Dialog';
import Icon from '../../../../components/common/Icon';
import Input from '../../../../components/common/Input';
import { useLanguage } from '../../../../hooks/useLanguage';
import { useSeller } from '../../../../hooks/useSeller';

/**
 * QUẢN LÝ SIZE / MÀU của sản phẩm đã tạo (mỗi thao tác gọi 1 API, kèm product.version):
 *   Thêm   -> POST   .../options/{SIZE|COLOR}/values
 *   Sửa    -> PATCH  .../options/{type}/values/{valueId}   (đổi tên áp dụng cho mọi SKU dùng giá trị đó)
 *   Xoá    -> DELETE .../options/{type}/values/{valueId}   (chỉ khi không SKU nào dùng)
 * - product: ProductResponse   - onAction('valueAdd'|'valueUpdate'|'valueDelete', payload) -> Promise<boolean>
 */
function OptionManager({ product, onAction, busy }) {
  const { t } = useLanguage();
  const { can } = useSeller();
  const [dialog, setDialog] = useState(null); // { mode: 'add'|'edit'|'delete', option, value }
  const [form, setForm] = useState({ label: '', hexColor: '#000000' });
  const [error, setError] = useState('');
  const locked = busy || !can('shop.product.update');

  const usage = (option, value) => product.variants.filter((variant) => variant.selections?.[option.type] === value.code).length;

  const open = (mode, option, value = null) => {
    setDialog({ mode, option, value });
    setError('');
    setForm({ label: value?.label ?? '', hexColor: value?.hexColor ?? '#000000' });
  };
  const close = () => setDialog(null);

  const submit = async () => {
    const { mode, option, value } = dialog;
    if (mode === 'delete') {
      if (await onAction('valueDelete', { optionType: option.type, valueId: value.id })) close();
      return;
    }
    const label = form.label.trim();
    if (!label) return setError(t('seller.optionManager.labelRequired'));
    const taken = option.values.some((item) => item.id !== value?.id && item.label.trim().toLowerCase() === label.toLowerCase());
    if (taken) return setError(t('seller.optionManager.duplicated'));
    const hexColor = option.type === 'COLOR' ? form.hexColor : null;
    const ok = mode === 'add'
      ? await onAction('valueAdd', { optionType: option.type, label, hexColor })
      : await onAction('valueUpdate', { optionType: option.type, valueId: value.id, label, hexColor });
    if (ok) close();
  };

  const used = dialog?.value ? usage(dialog.option, dialog.value) : 0;
  const title = dialog
    ? t(`seller.optionManager.${dialog.mode}Title`, { option: dialog.option.displayName.toLowerCase(), value: dialog.value?.label ?? '' })
    : '';

  return (
    <div className="option-manager">
      <h3 className="option-manager__title">{t('seller.optionManager.title')}</h3>
      {product.options.map((option) => (
        <div key={option.type} className="option-manager__row">
          <span className="option-manager__name">{option.displayName}</span>
          <div className="option-manager__values">
            {option.values.map((value) => {
              const count = usage(option, value);
              return (
                <span key={value.id} className="option-chip">
                  <button type="button" className="option-chip__main" disabled={locked} onClick={() => open('edit', option, value)} title={t('seller.optionManager.editHint')}>
                    {option.type === 'COLOR' && <span className="tag-input__swatch" style={{ background: value.hexColor ?? 'transparent' }} aria-hidden="true" />}
                    {value.label}
                    <span className="option-chip__count">{count}</span>
                  </button>
                  <button
                    type="button"
                    className="option-chip__remove"
                    disabled={locked || count > 0 || option.values.length <= 1}
                    title={count > 0 ? t('seller.optionManager.inUse', { count }) : option.values.length <= 1 ? t('seller.optionManager.last') : t('seller.optionManager.delete')}
                    aria-label={`${t('seller.optionManager.delete')} ${value.label}`}
                    onClick={() => open('delete', option, value)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              );
            })}
            <button type="button" className="option-chip option-chip--add" disabled={locked} onClick={() => open('add', option)}>
              <Icon name="plus" size={14} /> {t('seller.optionManager.add')}
            </button>
          </div>
        </div>
      ))}
      <p className="cell-sub option-manager__hint">{t('seller.optionManager.hint')}</p>

      <Dialog
        open={dialog !== null}
        onClose={close}
        size="sm"
        title={title}
        footer={
          <>
            <Button variant="ghost" onClick={close}>{t('common.cancel')}</Button>
            <Button variant={dialog?.mode === 'delete' ? 'danger' : 'primary'} onClick={submit} disabled={busy}>
              {busy ? t('common.saving') : dialog?.mode === 'delete' ? t('seller.optionManager.delete') : t('common.save')}
            </Button>
          </>
        }
      >
        {dialog?.mode === 'delete' ? (
          <p>{t('seller.optionManager.deleteText', { value: dialog.value.label })}</p>
        ) : (
          <div className="seller-form">
            <div className={dialog?.option.type === 'COLOR' ? 'option-manager__color-row' : ''}>
              <Input
                label={dialog?.option.displayName ?? ''}
                value={form.label}
                maxLength={100}
                error={error}
                autoFocus
                onChange={(e) => { setError(''); setForm((f) => ({ ...f, label: e.target.value })); }}
              />
              {dialog?.option.type === 'COLOR' && (
                <label className="option-manager__picker">
                  <span className="field__label">{t('seller.optionManager.swatch')}</span>
                  <input type="color" value={form.hexColor} onChange={(e) => setForm((f) => ({ ...f, hexColor: e.target.value }))} />
                </label>
              )}
            </div>
            {dialog?.mode === 'edit' && used > 0 && (
              <p className="seller-note">
                <Icon name="info" size={18} />
                <span>{t('seller.optionManager.renameNote', { count: used })}</span>
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

export default OptionManager;
