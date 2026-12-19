import { useRef, useState } from 'react';
import Button from '../../../../components/common/Button';
import Dialog from '../../../../components/common/Dialog';
import Icon from '../../../../components/common/Icon';
import Input from '../../../../components/common/Input';
import { useLanguage } from '../../../../hooks/useLanguage';
import { COLOR_PRESETS, optionValueError, presetOptionValue, toCode } from '../../../../utils/productEditor';
import { guessColorHex } from '../../../../utils/productVariants';

/** The same size tags, colour palette and rename dialog in create and edit forms. */
export default function ProductOptionFields({ options, onAdd, onUpdate, onRemove, disabled = false, usage, persisted = false }) {
  const { t, language } = useLanguage();
  const [drafts, setDrafts] = useState({ SIZE: '', COLOR: '' });
  const [errors, setErrors] = useState({});
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({ label: '', hexColor: '#000000' });
  const [pending, setPending] = useState(false);
  const [picking, setPicking] = useState(false);
  const submitting = useRef(false);
  const locked = disabled || pending;
  const valuesOf = type => options.find(option => option.type === type)?.values ?? [];
  const countOf = (type, value) => usage?.(type, value) ?? 0;
  const removalReason = (type, value) => {
    const count = countOf(type, value);
    if (count > 0) return t('seller.optionManager.inUse', { count });
    if ((type === 'SIZE' || persisted) && valuesOf(type).length <= 1) return t('seller.optionManager.last');
    return '';
  };
  const act = async action => {
    if (disabled || submitting.current) return false;
    submitting.current = true;
    setPending(true);
    try { return (await action()) !== false; }
    finally { submitting.current = false; setPending(false); }
  };
  const add = async (type, preset) => {
    const label = (preset?.label ?? drafts[type]).trim();
    const value = { code: toCode(label), label, hexColor: type === 'COLOR' ? preset?.hex ?? guessColorHex(label) : null };
    const error = optionValueError(valuesOf(type), value);
    setErrors(current => ({ ...current, [type]: error ? t(`seller.optionManager.${error}`) : '' }));
    if (error) return;
    if (await act(() => onAdd(type, value))) setDrafts(current => ({ ...current, [type]: '' }));
  };
  const togglePreset = async preset => {
    const selected = presetOptionValue(valuesOf('COLOR'), preset);
    if (!selected) return add('COLOR', preset);
    const reason = removalReason('COLOR', selected);
    if (reason) return setErrors(current => ({ ...current, COLOR: reason }));
    setErrors(current => ({ ...current, COLOR: '' }));
    await act(() => onRemove('COLOR', selected));
  };
  const edit = (type, value) => {
    setDialog({ type, value });
    setForm({ label: value.label, hexColor: value.hexColor ?? guessColorHex(value.label) ?? '#000000' });
    setErrors(current => ({ ...current, dialog: '' }));
  };
  const save = async () => {
    const value = { ...dialog.value, label: form.label.trim(), hexColor: dialog.type === 'COLOR' ? form.hexColor : null };
    const error = optionValueError(valuesOf(dialog.type), value, dialog.value.code);
    if (error) return setErrors(current => ({ ...current, dialog: t(`seller.optionManager.${error}`) }));
    if (await act(() => onUpdate(dialog.type, dialog.value, value))) setDialog(null);
  };

  // Chưa có màu nào -> mở sẵn bảng màu để chọn
  const colorPicker = picking || valuesOf('COLOR').length === 0;
  const draftInput = (type, inputLabel) => <>
    <input value={drafts[type]} maxLength={100} placeholder={inputLabel} aria-label={inputLabel}
      onChange={event => { setDrafts(current => ({ ...current, [type]: event.target.value })); setErrors(current => ({ ...current, [type]: '' })); }}
      onKeyDown={event => { if (event.key === 'Enter' || (type === 'SIZE' && event.key === ',')) { event.preventDefault(); add(type); } }} />
    <button type="button" className="text-btn" onClick={() => add(type)}>{t('seller.productForm.add')}</button>
  </>;

  return (
    <div className="product-options">
      {['SIZE', 'COLOR'].map(type => {
        const values = valuesOf(type);
        const label = t(`seller.productForm.${type === 'SIZE' ? 'size' : 'color'}`);
        const inputLabel = t(`seller.productForm.${type === 'SIZE' ? 'addSize' : 'customColor'}`);
        return <fieldset key={type} className="product-fieldset product-options__group" disabled={locked}>
          <legend className="field__label">{label}</legend>
          <div className="tag-input">
            {values.map(value => {
              const reason = removalReason(type, value);
              return <span key={value.code} className="option-chip">
                <button type="button" className="option-chip__main" onClick={() => edit(type, value)}
                  aria-label={`${t('common.edit')} ${label} ${value.label}`} title={t('seller.optionManager.editHint')}>
                  {type === 'COLOR' && <span className="tag-input__swatch" style={{ background: value.hexColor ?? 'transparent' }} aria-hidden="true" />}
                  {value.label}
                  {persisted && <span className="option-chip__count">{countOf(type, value)}</span>}
                </button>
                <button type="button" className="option-chip__remove" disabled={!!reason} title={reason || t('common.delete')}
                  aria-label={`${t('common.delete')} ${label} ${value.label}`} onClick={() => act(() => onRemove(type, value))}>
                  <Icon name="close" size={14} />
                </button>
              </span>;
            })}
            {type === 'SIZE' ? draftInput(type, inputLabel) : (
              <button type="button" className="text-btn option-add" aria-expanded={colorPicker} onClick={() => setPicking(open => !open)}>
                <Icon name={colorPicker ? 'close' : 'plus'} size={14} />{t(colorPicker ? 'seller.productForm.closeColors' : 'seller.productForm.addColor')}
              </button>
            )}
          </div>
          {/* Màu: chỉ hiện các màu đang bán; bảng màu có sẵn + ô "màu khác" mở khi bấm "+ Thêm màu" */}
          {type === 'COLOR' && colorPicker && (
            <div className="color-picker">
              <div className="color-palette">
                {COLOR_PRESETS.filter(preset => !presetOptionValue(values, preset)).map(preset => (
                  <button type="button" key={preset.label} className="color-palette__choice" onClick={() => togglePreset(preset)}>
                    <span className="tag-input__swatch" style={{ background: preset.hex }} aria-hidden="true" />
                    {language === 'en' ? preset.en : preset.label}
                  </button>
                ))}
              </div>
              <div className="tag-input">{draftInput(type, inputLabel)}</div>
            </div>
          )}
          {errors[type] && <p className="field__error" role="alert">{errors[type]}</p>}
          {persisted && !values.length && <p className="field__hint">{t('seller.optionManager.newGroupHint')}</p>}
        </fieldset>;
      })}
      <p className="field__hint">{t(persisted ? 'seller.optionManager.hint' : 'seller.productForm.optionEditHint')}</p>
      <Dialog open={dialog !== null} onClose={() => !pending && setDialog(null)} size="sm"
        title={dialog ? t('seller.optionManager.editTitle', { option: t(`seller.productForm.${dialog.type === 'SIZE' ? 'size' : 'color'}`).toLowerCase(), value: dialog.value.label }) : ''}
        footer={<><Button variant="ghost" disabled={locked} onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
          <Button disabled={locked} onClick={save}>{pending ? t('common.saving') : t('common.save')}</Button></>}>
        <fieldset className="product-fieldset seller-form" disabled={locked}>
          <Input label={t(`seller.productForm.${dialog?.type === 'SIZE' ? 'size' : 'color'}`)} value={form.label} maxLength={100}
            error={errors.dialog} onChange={event => setForm(current => ({ ...current, label: event.target.value }))} />
          {dialog?.type === 'COLOR' && <label className="option-manager__picker"><span className="field__label">{t('seller.optionManager.swatch')}</span>
            <input type="color" value={form.hexColor} onChange={event => setForm(current => ({ ...current, hexColor: event.target.value }))} /></label>}
          {persisted && dialog && countOf(dialog.type, dialog.value) > 0 && <p className="field__hint">{t('seller.optionManager.renameNote', { count: countOf(dialog.type, dialog.value) })}</p>}
        </fieldset>
      </Dialog>
    </div>
  );
}
