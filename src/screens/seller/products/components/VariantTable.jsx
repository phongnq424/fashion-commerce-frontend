import { useState } from 'react';
import Button from '../../../../components/common/Button';
import Dialog from '../../../../components/common/Dialog';
import Icon from '../../../../components/common/Icon';
import Input from '../../../../components/common/Input';
import Select from '../../../../components/common/FieldSelect';
import StatusBadge from '../../../../components/common/StatusBadge';
import { useSeller } from '../../../../hooks/useSeller';
import { useLanguage } from '../../../../hooks/useLanguage';
import { variantLabel } from '../../../../services/seller/catalogOptions';
import { formatPrice } from '../../../../utils/format';
import { statusTone } from '../../../../utils/status';
import { moneyInput, priceError, toCode } from '../../../../utils/productEditor';

const digits = (value) => String(value ?? '').replace(/\D/g, '');

/**
 * BẢNG SKU khi SỬA sản phẩm (mỗi thay đổi gọi 1 API riêng, kèm product.version):
 *   Giá / giá gốc   -> PUT .../variants/{id}/price
 *   Bật / tắt SKU   -> PUT .../variants/{id}/status
 *   Mã SKU, cân nặng -> PATCH .../variants/{id}
 *   Tồn kho         -> PUT /shops/{shopId}/products/variants/{id}/inventory (không cần version)
 *   Thêm SKU        -> POST .../variants (chọn từ các giá trị phân loại đã có)
 * - product: ProductResponse   - onAction(type, variant | null, payload) -> Promise   - busy
 */
function VariantTable({ product, onAction, busy }) {
  const { can } = useSeller();
  const { t, language } = useLanguage();
  const [dialog, setDialog] = useState(null); // { type: 'price'|'info'|'stock'|'add', variant }
  const [form, setForm] = useState({});
  const [priceRows, setPriceRows] = useState(null);
  const [priceVersion, setPriceVersion] = useState(null);
  const [bulkPrice, setBulkPrice] = useState({ priceMinor: '', compareAtPriceMinor: '' });
  const [clearCompare, setClearCompare] = useState(false);
  const [priceMessage, setPriceMessage] = useState('');
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value?.target ? value.target.value : value }));

  const [errors, setErrors] = useState({});

  // SKU gợi ý khi đổi phân loại: <mã sản phẩm>-<SIZE>-<MÀU>
  const suggestSku = (selections, fallback) => {
    const prefix = toCode(product.sellerProductCode || String(fallback || 'SP').split('-')[0]);
    const parts = product.options.map((o) => o.values.find((v) => v.code === selections[o.type])?.label ?? selections[o.type]);
    return [prefix, ...parts.filter(Boolean).map(toCode)].join('-');
  };
  const sameCombo = (a, b) => product.options.every((o) => a[o.type] === b[o.type]);
  const comboTaken = (selections, exceptId) => product.variants.some((item) => item.id !== exceptId && sameCombo(item.selections ?? {}, selections));
  const skuTaken = (sku, exceptId) => product.variants.some((item) => item.id !== exceptId && item.sellerSku.toUpperCase() === sku.trim().toUpperCase());

  // Đổi size/màu trong hộp "Sửa": nếu SKU đang là mã cũ/mã gợi ý thì tự cập nhật theo phân loại mới.
  const setOption = (type) => (value) => {
    setErrors({});
    setForm((f) => {
      const next = { ...f, [type]: value };
      const selections = Object.fromEntries(product.options.map((o) => [o.type, next[o.type]]));
      if (dialog?.type === 'info' && (f.sellerSku === dialog.variant.sellerSku || f.sellerSku === f.autoSku)) {
        const auto = sameCombo(selections, dialog.variant.selections ?? {}) ? dialog.variant.sellerSku : suggestSku(selections, dialog.variant.sellerSku);
        return { ...next, sellerSku: auto, autoSku: auto };
      }
      return next;
    });
  };

  const open = (type, variant) => {
    setDialog({ type, variant });
    setErrors({});
    if (type === 'price') setForm({ priceMinor: String(variant.priceMinor), compareAtPriceMinor: variant.compareAtPriceMinor ? String(variant.compareAtPriceMinor) : '' });
    if (type === 'info') setForm({ ...(variant.selections ?? {}), sellerSku: variant.sellerSku, barcode: variant.barcode ?? '', weightGrams: String(variant.weightGrams) });
    if (type === 'stock') setForm({ quantityOnHand: String(variant.quantityOnHand), reorderPoint: String(variant.reorderPoint), note: '' });
    if (type === 'add') {
      const first = Object.fromEntries(product.options.map((o) => [o.type, o.values[0]?.code ?? '']));
      setForm({ ...first, sellerSku: '', priceMinor: String(product.variants[0]?.priceMinor ?? ''), compareAtPriceMinor: '', initialStock: '0', reorderPoint: '5', weightGrams: '300' });
    }
  };

  const close = () => setDialog(null);

  const editPrices = () => {
    setPriceRows(Object.fromEntries(product.variants.map(v => [v.id, { priceMinor: String(v.priceMinor), compareAtPriceMinor: v.compareAtPriceMinor == null ? '' : String(v.compareAtPriceMinor) }])));
    setPriceVersion(product.version);
    setPriceMessage('');
  };
  const savePrices = async () => {
    for (const row of Object.values(priceRows)) {
      const error = priceError(row);
      if (error) { setPriceMessage(t(`seller.productForm.validation.${error}`)); return; }
    }
    setPriceMessage('');
    const ok = await onAction('bulkPrice', null, { expectedVersion: priceVersion, items: Object.entries(priceRows).map(([variantId, row]) => ({ variantId, priceMinor: Number(row.priceMinor), compareAtPriceMinor: row.compareAtPriceMinor === '' ? null : Number(row.compareAtPriceMinor) })) });
    if (ok) setPriceRows(null);
  };
  const applyPrices = () => setPriceRows(current => Object.fromEntries(Object.entries(current).map(([id, row]) => [id, {
    priceMinor: bulkPrice.priceMinor !== '' ? bulkPrice.priceMinor : row.priceMinor,
    compareAtPriceMinor: clearCompare ? '' : bulkPrice.compareAtPriceMinor !== '' ? bulkPrice.compareAtPriceMinor : row.compareAtPriceMinor,
  }])));

  const submit = async () => {
    const { variant } = dialog;
    let { type } = dialog;
    let payload;
    const selections = Object.fromEntries(product.options.map((o) => [o.type, form[o.type]]));
    if (type === 'add' || type === 'info') {
      const next = {};
      if (!form.sellerSku.trim()) next.sellerSku = t('seller.variantTable.skuRequired');
      const changed = type === 'add' || !sameCombo(selections, variant.selections ?? {});
      if (changed && comboTaken(selections, variant?.id)) next.combo = t('seller.variantTable.comboTaken');
      if (!next.sellerSku && skuTaken(form.sellerSku, variant?.id)) next.sellerSku = t('seller.variantTable.skuTaken');
      setErrors(next);
      if (Object.keys(next).length) return;
      if (type === 'info' && changed) type = 'options';
    }
    if (type === 'price') payload = { priceMinor: Number(form.priceMinor), compareAtPriceMinor: form.compareAtPriceMinor ? Number(form.compareAtPriceMinor) : null };
    if (type === 'info') payload = { sellerSku: form.sellerSku.trim(), barcode: form.barcode.trim() || null, weightGrams: Number(form.weightGrams) || 1 };
    if (type === 'options') {
      const sellerSku = form.sellerSku.trim();
      const info = { sellerSku, barcode: form.barcode.trim() || null, weightGrams: Number(form.weightGrams) || variant.weightGrams };
      payload = {
        selections,
        info,
        // Dùng khi SKU đã có đơn: tạo SKU mới (mã SKU phải khác mã cũ vì SKU cũ vẫn được giữ lại).
        create: {
          sellerSku: sellerSku.toUpperCase() === variant.sellerSku.toUpperCase() ? suggestSku(selections, variant.sellerSku) : sellerSku,
          barcode: info.barcode,
          selections,
          priceMinor: variant.priceMinor,
          compareAtPriceMinor: variant.compareAtPriceMinor ?? null,
          weightGrams: info.weightGrams,
          initialStock: Math.max(0, variant.quantityOnHand - variant.quantityReserved),
          reorderPoint: variant.reorderPoint,
        },
      };
    }
    if (type === 'change') {
      payload = {
        sellerSku: form.sellerSku.trim(),
        barcode: form.barcode.trim() || null,
        selections,
        priceMinor: variant.priceMinor,
        compareAtPriceMinor: variant.compareAtPriceMinor ?? null,
        weightGrams: Number(form.weightGrams) || variant.weightGrams,
        initialStock: Math.max(0, variant.quantityOnHand - variant.quantityReserved),
        reorderPoint: variant.reorderPoint,
      };
    }
    if (type === 'stock') payload = { quantityOnHand: Number(form.quantityOnHand), reorderPoint: Number(form.reorderPoint), note: form.note.trim() || null };
    if (type === 'add') {
      payload = {
        sellerSku: form.sellerSku.trim(),
        barcode: null,
        selections: Object.fromEntries(product.options.map((o) => [o.type, form[o.type]])),
        priceMinor: Number(form.priceMinor),
        compareAtPriceMinor: form.compareAtPriceMinor ? Number(form.compareAtPriceMinor) : null,
        weightGrams: Number(form.weightGrams) || 300,
        initialStock: Number(form.initialStock) || 0,
        reorderPoint: Number(form.reorderPoint) || 0,
      };
    }
    const ok = await onAction(type, variant ?? null, payload);
    if (ok) close();
  };

  const title = dialog ? t(`seller.variantTable.dialogs.${dialog.type}`) : '';

  return (
    <>
      <div className="product-price-actions">
        {priceRows ? <>
          <Button disabled={busy} onClick={savePrices}>{t('seller.productForm.savePrices')}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => { setPriceRows(null); setPriceMessage(''); }}>{t('common.cancel')}</Button>
        </> : <Button variant="outline" disabled={busy || !can('shop.product.update')} onClick={editPrices}>{t('seller.productForm.editPrices')}</Button>}
      </div>
      {priceRows && <div className="product-bulk">
        {['priceMinor', 'compareAtPriceMinor'].map(key => <label key={key}><span>{t(`seller.productForm.${key === 'priceMinor' ? 'price' : 'compareAt'}`)}</span>
          <input className="cell-input" inputMode="numeric" disabled={busy || (key === 'compareAtPriceMinor' && clearCompare)} value={moneyInput(bulkPrice[key])} onChange={e => setBulkPrice({ ...bulkPrice, [key]: digits(e.target.value) })} /></label>)}
        <label className="product-check"><input type="checkbox" disabled={busy} checked={clearCompare} onChange={e => setClearCompare(e.target.checked)} />{t('seller.productForm.clearCompare')}</label>
        <Button variant="outline" disabled={busy} onClick={applyPrices}>{t('seller.productForm.applyAll')}</Button>
        <p className="field__hint">{t('seller.productForm.bulkHint')}</p>
      </div>}
      {priceMessage && <p className="field__error" role="alert">{priceMessage}</p>}
      <div className="seller-table-wrap" tabIndex={0} role="region" aria-label={t('seller.productForm.priceTable')}>
        <table className="seller-table">
          <thead>
            <tr>
              <th>{t('seller.productForm.variant')}</th>
              <th>SKU</th>
              <th className="num">{t('seller.productForm.price')}</th>
              <th className="num">{t('seller.variantTable.available')}</th>
              <th>{t('seller.products.columns.status')}</th>
              <th className="actions">{t('seller.products.columns.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {product.variants.map((variant) => (
              <tr key={variant.id}>
                <td>{variantLabel(product, variant)}</td>
                <td>
                  <code className="sku">{variant.sellerSku}</code>
                </td>
                <td className="num">
                  {priceRows ? <div className="product-price-inputs">{['priceMinor', 'compareAtPriceMinor'].map(key => <label key={key}>
                    <span>{t(`seller.productForm.${key === 'priceMinor' ? 'price' : 'compareAt'}`)}</span>
                    <input className="cell-input" inputMode="numeric" disabled={busy} value={moneyInput(priceRows[variant.id]?.[key])} aria-label={`${variantLabel(product, variant)} — ${t(`seller.productForm.${key === 'priceMinor' ? 'price' : 'compareAt'}`)}`}
                      onChange={e => setPriceRows(current => ({ ...current, [variant.id]: { ...current[variant.id], [key]: digits(e.target.value) } }))} />
                  </label>)}</div> : <>{formatPrice(variant.priceMinor, language)}
                    {variant.compareAtPriceMinor != null && <s className="cell-sub">{formatPrice(variant.compareAtPriceMinor, language)}</s>}</>}
                </td>
                <td className="num">
                  <span className={variant.availableQuantity <= 0 ? 'text-danger' : variant.availableQuantity <= variant.reorderPoint ? 'text-warning' : ''}>{variant.availableQuantity}</span>
                  <span className="cell-sub">{t('seller.variantTable.onHand', { onHand: variant.quantityOnHand, reserved: variant.quantityReserved })}</span>
                </td>
                <td>
                  <StatusBadge tone={statusTone(variant.status)}>{t(`seller.variantStatus.${variant.status}`)}</StatusBadge>
                </td>
                <td className="actions">
                  <button type="button" className="text-btn" disabled={busy || !!priceRows || !can('shop.sku.manage')} onClick={() => open('price', variant)}>
                    {t('seller.variantTable.editPrice')}
                  </button>
                  <button type="button" className="text-btn" disabled={busy || !!priceRows || !can('shop.inventory.adjust')} onClick={() => open('stock', variant)}>
                    {t('seller.variantTable.editStock')}
                  </button>
                  <button type="button" className="text-btn" disabled={busy || !!priceRows || !can('shop.sku.manage')} onClick={() => open('info', variant)}>
                    {t('common.edit')}
                  </button>
                  <button
                    type="button"
                    className={`text-btn ${variant.status === 'ACTIVE' ? 'text-btn--danger' : ''}`}
                    disabled={busy || !!priceRows || !can('shop.sku.manage')}
                    onClick={() => onAction('status', variant, { status: variant.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })}
                  >
                    {variant.status === 'ACTIVE' ? t('seller.variantTable.disable') : t('seller.variantTable.enable')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="variant-table__foot">
        <Button variant="outline" size="sm" disabled={busy || !!priceRows || !can('shop.sku.manage')} onClick={() => open('add')}>
          + {t('seller.variantTable.addVariant')}
        </Button>
        <span className="cell-sub">{t('seller.variantTable.optionsLocked')}</span>
      </div>

      <Dialog
        open={dialog !== null}
        onClose={close}
        size="sm"
        title={title}
        description={dialog?.variant ? `${variantLabel(product, dialog.variant)} · ${dialog.variant.sellerSku}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button onClick={submit} disabled={busy}>
              {busy ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <div className="seller-form">
          {dialog?.type === 'price' && (
            <>
              <Input label={t('seller.productForm.price')} inputMode="numeric" value={form.priceMinor} onChange={(e) => set('priceMinor')(digits(e.target.value))} />
              <Input label={t('seller.productForm.compareAt')} inputMode="numeric" value={form.compareAtPriceMinor} hint={t('seller.variantTable.compareHint')} onChange={(e) => set('compareAtPriceMinor')(digits(e.target.value))} />
            </>
          )}
          {dialog?.type === 'info' && (
            <>
              <OptionSelects product={product} form={form} onChange={setOption} error={errors.combo} />
              {!sameCombo(form, dialog.variant.selections ?? {}) && (
                <p className="seller-note seller-note--warning">
                  <Icon name="info" size={18} />
                  <span>{t('seller.variantTable.changeNote', { from: variantLabel(product, dialog.variant) })}</span>
                </p>
              )}
              <Input label="SKU" value={form.sellerSku} maxLength={100} error={errors.sellerSku} onChange={(e) => { setErrors({}); set('sellerSku')(e); }} />
              <Input label={t('seller.variantTable.barcode')} value={form.barcode} maxLength={100} onChange={set('barcode')} />
              <Input label={t('seller.productForm.weight')} inputMode="numeric" value={form.weightGrams} onChange={(e) => set('weightGrams')(digits(e.target.value))} />
            </>
          )}
          {dialog?.type === 'stock' && (
            <>
              <Input label={t('seller.inventory.onHand')} inputMode="numeric" value={form.quantityOnHand} hint={t('seller.inventory.reservedHint', { count: dialog.variant.quantityReserved })} onChange={(e) => set('quantityOnHand')(digits(e.target.value))} />
              <Input label={t('seller.productForm.reorder')} inputMode="numeric" value={form.reorderPoint} onChange={(e) => set('reorderPoint')(digits(e.target.value))} />
              <Input label={t('seller.inventory.note')} value={form.note} onChange={set('note')} />
            </>
          )}
          {dialog?.type === 'add' && (
            <>
              <OptionSelects product={product} form={form} onChange={setOption} error={errors.combo} />
              <Input label="SKU" value={form.sellerSku} maxLength={100} error={errors.sellerSku} onChange={(e) => { setErrors({}); set('sellerSku')(e); }} />
              <div className="seller-form__row">
                <Input label={t('seller.productForm.price')} inputMode="numeric" value={form.priceMinor} onChange={(e) => set('priceMinor')(digits(e.target.value))} />
                <Input label={t('seller.productForm.stock')} inputMode="numeric" value={form.initialStock} onChange={(e) => set('initialStock')(digits(e.target.value))} />
              </div>
            </>
          )}
        </div>
      </Dialog>
    </>
  );
}

/** Ô chọn size / màu — lấy từ danh sách của sản phẩm (thêm/sửa ở mục "Size & màu sắc"). */
function OptionSelects({ product, form, onChange, error }) {
  const { t } = useLanguage();
  return (
    <div className="variant-options">
      <div className="seller-form__row">
        {product.options.map((option) => (
          <Select key={option.type} label={option.displayName} options={option.values.map((v) => ({ id: v.code, name: v.label }))} value={form[option.type] ?? ''} onChange={onChange(option.type)} className={error ? 'field--error' : ''} />
        ))}
      </div>
      {error ? <p className="field__error" role="alert"><Icon name="alert" size={16} />{error}</p> : <p className="cell-sub">{t('seller.variantTable.optionsHint')}</p>}
    </div>
  );
}

export default VariantTable;
