import { useEffect, useRef, useState } from 'react';
import Button from '../../../../components/common/Button';
import Dialog from '../../../../components/common/Dialog';
import Icon from '../../../../components/common/Icon';
import Input from '../../../../components/common/Input';
import Select from '../../../../components/common/FieldSelect';
import { useSeller } from '../../../../hooks/useSeller';
import { useLanguage } from '../../../../hooks/useLanguage';
import { variantLabel } from '../../../../services/seller/catalogOptions';
import {
  changedCells, cleanCell, decimalInput, digits, missingSelections, moneyInput, parseClipboardGrid,
  quickEditRequests, sortVariants, STOCK_FIELDS, suggestVariantSku, variantCells,
} from '../../../../utils/productEditor';

const BASIC = ['priceMinor', 'compareAtPriceMinor', 'quantityOnHand'];
const ADVANCED = ['reorderPoint', 'weightGrams', 'lengthCm', 'widthCm', 'heightCm'];
const LABELS = { priceMinor: 'price', compareAtPriceMinor: 'compareAt', quantityOnHand: 'stock', reorderPoint: 'reorder', weightGrams: 'weight', lengthCm: 'lengthCm', widthCm: 'widthCm', heightCm: 'heightCm' };
const MONEY = new Set(['priceMinor', 'compareAtPriceMinor']);
const ALL = '*';
const EMPTY_BULK = Object.fromEntries([...BASIC, ...ADVANCED].map(key => [key, '']));

/**
 * BẢNG SKU khi SỬA sản phẩm — sửa trực tiếp như bảng tính (giống bảng ở form tạo sản phẩm):
 *  - Mọi ô (SKU, giá, giá gốc, tồn kho, [mức cảnh báo, kiện hàng], đang bán) sửa tại chỗ, ô đã sửa được tô màu.
 *  - Hàng "Áp dụng cho" điền nhanh cho tất cả / 1 size / 1 màu. Dán nhiều ô từ Excel (Ctrl+V). Enter = xuống dòng.
 *  - Nút "Lưu thay đổi" gửi 2 yêu cầu: PUT .../variants/bulk (giá, SKU, kiện hàng, bật/tắt)
 *    và PUT .../inventory (tồn kho) — mỗi yêu cầu lưu cả lô hoặc không lưu gì.
 *  - Đổi size/màu của 1 SKU: biểu tượng bút cạnh tên phân loại (onAction('options' | 'change')).
 * - product: ProductResponse  - onSave({ variants, inventory }) -> Promise<{ variants: bool, inventory: bool }>
 * - onAction(type, variant | null, payload) -> Promise<bool>  - busy
 */
function VariantTable({ product, onAction, onSave, busy }) {
  const { can } = useSeller();
  const { t } = useLanguage();
  const canEdit = can('shop.product.update');
  const canStock = can('shop.inventory.adjust');
  const [edits, setEdits] = useState({});
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [target, setTarget] = useState(ALL);
  const [bulk, setBulk] = useState(EMPTY_BULK);
  const [dialog, setDialog] = useState(null); // SKU đang đổi size/màu
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const tableRef = useRef(null);

  const fields = advanced ? [...BASIC, ...ADVANCED] : BASIC;
  const columns = ['sellerSku', ...fields];
  const rows = sortVariants(product);
  const changed = changedCells(product, edits);
  const dirty = Object.keys(changed).length;
  const missing = missingSelections(product);
  const editable = (field) => (STOCK_FIELDS.includes(field) ? canStock : canEdit);
  const cellsOf = (variant) => ({ ...variantCells(variant), ...edits[variant.id] });
  const fieldLabel = (field) => (field === 'sellerSku' ? 'SKU' : t(`seller.productForm.${LABELS[field]}`));

  // Rời trang khi còn thay đổi chưa lưu -> trình duyệt hỏi lại
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const setCells = (updates) => {
    setEdits((current) => {
      const next = { ...current };
      updates.forEach(([id, field, value]) => { next[id] = { ...next[id], [field]: value }; });
      return next;
    });
    setErrors((current) => {
      const next = { ...current };
      updates.forEach(([id, field]) => { if (next[id]?.[field]) { next[id] = { ...next[id] }; delete next[id][field]; } });
      return next;
    });
    setMessage('');
  };

  const change = (variant, field, raw) => {
    if (field === 'sellerSku') return setCells([[variant.id, field, raw]]);
    if (field.endsWith('Cm')) {
      const value = raw.replace(',', '.');
      return decimalInput(value) ? setCells([[variant.id, field, value]]) : undefined;
    }
    return setCells([[variant.id, field, digits(raw)]]);
  };

  // Dán khối ô từ Excel/Google Sheets: điền từ ô đang đứng sang phải và xuống dưới
  const paste = (event, rowIndex, field) => {
    const grid = parseClipboardGrid(event.clipboardData.getData('text'));
    if (grid.length === 1 && grid[0].length === 1) return;
    event.preventDefault();
    const start = columns.indexOf(field);
    const updates = [];
    grid.forEach((line, r) => {
      const variant = rows[rowIndex + r];
      if (!variant) return;
      line.forEach((raw, c) => {
        const column = columns[start + c];
        if (column && editable(column)) updates.push([variant.id, column, cleanCell(column, raw)]);
      });
    });
    setCells(updates);
  };

  const focusCell = (row, col) => {
    const input = tableRef.current?.querySelector(`[data-row="${row}"][data-col="${col}"]`);
    if (input) { input.focus(); input.select(); }
  };
  const keyDown = (event, rowIndex, field) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    focusCell(rowIndex + (event.shiftKey ? -1 : 1), columns.indexOf(field));
  };

  // Hàng "Áp dụng cho": tất cả SKU, 1 size hoặc 1 màu
  const targets = [
    { id: ALL, name: t('seller.variantTable.allSkus', { count: rows.length }) },
    ...product.options.flatMap((option) => option.values.map((value) => {
      const count = rows.filter((v) => v.selections?.[option.type] === value.code).length;
      return { id: `${option.type}:${value.code}`, name: t('seller.variantTable.targetOption', { option: option.displayName, value: value.label, count }) };
    })),
  ];
  const targetRows = () => {
    if (target === ALL) return rows;
    const [type, code] = target.split(':');
    return rows.filter((v) => v.selections?.[type] === code);
  };
  // Ô điền nhanh để trống = giữ nguyên; giá gốc nhập 0 = bỏ giá gốc
  const applyBulk = () => {
    const updates = [];
    targetRows().forEach((variant) => {
      fields.forEach((field) => {
        if (!editable(field) || bulk[field] === '') return;
        const clear = field === 'compareAtPriceMinor' && Number(bulk[field]) === 0;
        updates.push([variant.id, field, clear ? '' : bulk[field]]);
      });
    });
    setCells(updates);
    setBulk(EMPTY_BULK);
  };

  const reset = () => { setEdits({}); setErrors({}); setMessage(''); };

  const save = async () => {
    const request = quickEditRequests(product, edits);
    const failed = Object.values(request.errors).flatMap((cells) => Object.values(cells));
    if (failed.length) {
      setErrors(request.errors);
      setMessage(t('seller.variantTable.invalid', { count: failed.length, message: t(failed[0]) }));
      return;
    }
    setErrors({});
    setMessage('');
    const saved = await onSave({ variants: request.variants, inventory: request.inventory });
    if (saved.variants && saved.inventory) return setEdits({});
    // Lưu được 1 phần: bỏ các ô đã lưu, giữ lại phần còn lại để người bán sửa rồi lưu tiếp
    setEdits((current) => Object.fromEntries(Object.entries(current).map(([id, cells]) => [id, Object.fromEntries(
      Object.entries(cells).filter(([field]) => (STOCK_FIELDS.includes(field) ? !saved.inventory : !saved.variants)),
    )])));
  };

  // ----- Đổi size/màu của 1 SKU -----
  const sameCombo = (a, b) => product.options.every((o) => a[o.type] === b[o.type]);
  const openOptions = (variant) => {
    setDialog(variant);
    setFormError('');
    setForm({ ...(variant.selections ?? {}), sellerSku: variant.sellerSku, autoSku: variant.sellerSku });
  };
  const setOption = (type) => (value) => {
    setFormError('');
    setForm((current) => {
      const next = { ...current, [type]: value };
      if (current.sellerSku !== current.autoSku) return next;
      const selections = Object.fromEntries(product.options.map((o) => [o.type, next[o.type]]));
      const auto = sameCombo(selections, dialog.selections ?? {}) ? dialog.sellerSku : suggestVariantSku(product, selections, dialog.sellerSku);
      return { ...next, sellerSku: auto, autoSku: auto };
    });
  };
  const submitOptions = async () => {
    const variant = dialog;
    const selections = Object.fromEntries(product.options.map((o) => [o.type, form[o.type]]));
    const sellerSku = form.sellerSku.trim();
    if (!sellerSku) return setFormError(t('seller.variantTable.skuRequired'));
    if (sameCombo(selections, variant.selections ?? {})) {
      if (sellerSku !== variant.sellerSku) setCells([[variant.id, 'sellerSku', sellerSku]]);
      return setDialog(null);
    }
    if (product.variants.some((item) => item.id !== variant.id && sameCombo(item.selections ?? {}, selections))) return setFormError(t('seller.variantTable.comboTaken'));
    if (product.variants.some((item) => item.id !== variant.id && item.sellerSku.toUpperCase() === sellerSku.toUpperCase())) return setFormError(t('seller.variantTable.skuTaken'));
    const packaging = { weightGrams: variant.weightGrams, lengthMm: variant.lengthMm, widthMm: variant.widthMm, heightMm: variant.heightMm };
    const ok = await onAction('options', variant, {
      selections,
      info: { sellerSku, barcode: variant.barcode ?? null, ...packaging },
      // Dùng khi SKU đã có đơn: tạo SKU mới (mã phải khác mã cũ vì SKU cũ vẫn được giữ lại).
      create: {
        sellerSku: sellerSku.toUpperCase() === variant.sellerSku.toUpperCase() ? suggestVariantSku(product, selections, variant.sellerSku) : sellerSku,
        barcode: variant.barcode ?? null,
        selections,
        priceMinor: variant.priceMinor,
        compareAtPriceMinor: variant.compareAtPriceMinor ?? null,
        ...packaging,
        initialStock: Math.max(0, variant.quantityOnHand - variant.quantityReserved),
        reorderPoint: variant.reorderPoint,
      },
    });
    if (ok) setDialog(null);
  };

  const cell = (variant, field, rowIndex, values) => {
    const error = errors[variant.id]?.[field];
    const isChanged = Boolean(changed[variant.id] && field in changed[variant.id]);
    const value = values[field];
    return (
      <input
        className={`cell-input${field === 'sellerSku' ? ' cell-input--sku' : ''}${isChanged ? ' cell-input--changed' : ''}${error ? ' cell-input--error' : ''}`}
        inputMode={field === 'sellerSku' ? undefined : field.endsWith('Cm') ? 'decimal' : 'numeric'}
        maxLength={field === 'sellerSku' ? 100 : undefined}
        disabled={busy || !editable(field)}
        value={MONEY.has(field) ? moneyInput(value) : value}
        title={error ? t(error) : undefined}
        aria-invalid={error ? true : undefined}
        aria-label={`${variantLabel(product, variant)} — ${fieldLabel(field)}`}
        data-row={rowIndex}
        data-col={columns.indexOf(field)}
        onChange={(e) => change(variant, field, e.target.value)}
        onPaste={(e) => paste(e, rowIndex, field)}
        onKeyDown={(e) => keyDown(e, rowIndex, field)}
      />
    );
  };

  return (
    <>
      {missing.length > 0 && (
        <div className="seller-note seller-note--warning variant-missing">
          <Icon name="info" size={18} />
          <span>{t('seller.variantTable.missing', {
            count: missing.length,
            list: missing.slice(0, 6).map((selections) => variantLabel(product, { selections })).join(', ') + (missing.length > 6 ? '…' : ''),
          })}</span>
          <Button size="sm" disabled={busy || !canEdit} onClick={() => onAction('fillMissing', null, { selections: missing })}>
            {t('seller.variantTable.createMissing', { count: missing.length })}
          </Button>
        </div>
      )}

      <div className="variant-edit-toolbar">
        <p className="field__hint">{t('seller.variantTable.editHint')}</p>
        <label className="product-check"><input type="checkbox" checked={advanced} onChange={(e) => setAdvanced(e.target.checked)} />{t('seller.variantTable.moreColumns')}</label>
      </div>

      <div className="seller-table-wrap" tabIndex={0} role="region" aria-label={t('seller.productForm.priceTable')} ref={tableRef}>
        <table className={`seller-table product-price-table variant-edit-table ${advanced ? 'product-price-table--advanced' : ''}`}>
          <thead>
            <tr>
              <th>{t('seller.productForm.variant')}</th>
              <th>SKU</th>
              {fields.map((field) => <th key={field}>{fieldLabel(field)}</th>)}
              <th className="variant-edit-table__active">{t('seller.variantTable.activeColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {/* Dòng điền nhanh: nằm ngay dưới tiêu đề, mỗi ô thẳng cột với dữ liệu */}
            <tr className="variant-builder__bulk">
              <td colSpan={2}>
                <select className="cell-input variant-edit-table__target" value={target} disabled={busy}
                  aria-label={t('seller.variantTable.applyTo')} onChange={(e) => setTarget(e.target.value)}>
                  {targets.map((option) => <option key={option.id} value={option.id}>{t('seller.variantTable.fillFor', { target: option.name })}</option>)}
                </select>
              </td>
              {fields.map((field) => (
                <td key={field}>
                  <input className="cell-input" inputMode={field.endsWith('Cm') ? 'decimal' : 'numeric'}
                    disabled={busy || !editable(field)}
                    placeholder={field === 'compareAtPriceMinor' ? t('seller.variantTable.clearComparePlaceholder') : '—'}
                    aria-label={`${t('seller.variantTable.applyTo')} — ${fieldLabel(field)}`}
                    value={MONEY.has(field) ? moneyInput(bulk[field]) : bulk[field]}
                    onChange={(e) => {
                      const raw = e.target.value.replace(',', '.');
                      if (field.endsWith('Cm') && !decimalInput(raw)) return;
                      setBulk({ ...bulk, [field]: field.endsWith('Cm') ? raw : digits(raw) });
                    }} />
                </td>
              ))}
              <td className="variant-edit-table__active">
                <Button size="sm" variant="outline" disabled={busy || fields.every((field) => bulk[field] === '')} onClick={applyBulk}>
                  {t('seller.variantTable.apply')}
                </Button>
              </td>
            </tr>
            {rows.map((variant, rowIndex) => {
              const values = cellsOf(variant);
              const [first, ...rest] = product.options.map((option) => ({ option, value: option.values.find((v) => v.code === variant.selections?.[option.type]) }));
              const activeChanged = Boolean(changed[variant.id] && 'active' in changed[variant.id]);
              return (
                <tr key={variant.id} className={values.active ? '' : 'variant-row--inactive'}>
                  <th scope="row">
                    <div className="variant-edit-table__label">
                      <span>
                        <strong>{first?.value?.label ?? variant.selections?.[first?.option.type] ?? '—'}</strong>
                        {rest.map(({ option, value }) => (
                          <span key={option.type} className="cell-sub">
                            {option.type === 'COLOR' && <span className="tag-input__swatch" style={{ background: value?.hexColor ?? 'transparent' }} />} {value?.label ?? variant.selections?.[option.type]}
                          </span>
                        ))}
                      </span>
                      {canEdit && (
                        <button type="button" className="icon-btn variant-edit-table__options" disabled={busy || dirty > 0}
                          title={dirty ? t('seller.variantTable.finishFirst') : t('seller.variantTable.changeOptions')}
                          aria-label={`${t('seller.variantTable.changeOptions')} — ${variantLabel(product, variant)}`} onClick={() => openOptions(variant)}>
                          <Icon name="edit" size={16} />
                        </button>
                      )}
                    </div>
                  </th>
                  <td>{cell(variant, 'sellerSku', rowIndex, values)}</td>
                  {fields.map((field) => (
                    <td key={field}>
                      {cell(variant, field, rowIndex, values)}
                      {field === 'quantityOnHand' && variant.quantityReserved > 0 && (
                        <span className="cell-sub">{t('seller.variantTable.reservedShort', { reserved: variant.quantityReserved, available: Math.max(0, Number(values.quantityOnHand || 0) - variant.quantityReserved) })}</span>
                      )}
                    </td>
                  ))}
                  <td className="variant-edit-table__active">
                    <label className={`product-check${activeChanged ? ' product-check--changed' : ''}`}>
                      <input type="checkbox" checked={values.active} disabled={busy || !canEdit}
                        aria-label={`${variantLabel(product, variant)} — ${t('seller.variantTable.activeColumn')}`}
                        onChange={(e) => setCells([[variant.id, 'active', e.target.checked]])} />
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className={`variant-savebar${dirty ? ' is-dirty' : ''}`}>
        <span className="variant-savebar__status">{dirty ? t('seller.variantTable.dirty', { count: dirty }) : t('seller.variantTable.clean')}</span>
        {message && <span className="field__error" role="alert"><Icon name="alert" size={16} />{message}</span>}
        <Button variant="ghost" disabled={busy || !dirty} onClick={reset}>{t('seller.variantTable.discard')}</Button>
        <Button disabled={busy || !dirty} onClick={save}>{busy ? t('common.saving') : t('seller.variantTable.save')}</Button>
      </div>

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        size="sm"
        title={t('seller.variantTable.dialogs.options')}
        description={dialog ? `${variantLabel(product, dialog)} · ${dialog.sellerSku}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
            <Button onClick={submitOptions} disabled={busy}>{busy ? t('common.saving') : t('common.save')}</Button>
          </>
        }
      >
        {dialog && (
          <div className="seller-form">
            <OptionSelects product={product} form={form} onChange={setOption} />
            {!sameCombo(form, dialog.selections ?? {}) && (
              <p className="seller-note seller-note--warning">
                <Icon name="info" size={18} />
                <span>{t('seller.variantTable.changeNote', { from: variantLabel(product, dialog) })}</span>
              </p>
            )}
            <Input label="SKU" value={form.sellerSku} maxLength={100} onChange={(e) => { setFormError(''); setForm((f) => ({ ...f, sellerSku: e.target.value })); }} />
            {formError && <p className="field__error" role="alert"><Icon name="alert" size={16} />{formError}</p>}
          </div>
        )}
      </Dialog>
    </>
  );
}

/** Ô chọn size / màu — lấy từ danh sách của sản phẩm (thêm/sửa ở mục "Size & màu sắc"). */
function OptionSelects({ product, form, onChange }) {
  const { t } = useLanguage();
  return (
    <div className="variant-options">
      <div className="seller-form__row">
        {product.options.map((option) => (
          <Select key={option.type} label={option.displayName} options={option.values.map((v) => ({ id: v.code, name: v.label }))} value={form[option.type] ?? ''} onChange={onChange(option.type)} />
        ))}
      </div>
      <p className="cell-sub">{t('seller.variantTable.optionsHint')}</p>
    </div>
  );
}

export default VariantTable;
