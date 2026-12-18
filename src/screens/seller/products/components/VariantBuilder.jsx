import { useEffect, useState } from 'react';
import Icon from '../../../../components/common/Icon';
import { useLanguage } from '../../../../hooks/useLanguage';
import { guessColorHex } from '../../../../utils/productVariants';
import { COLOR_PRESETS, digits, moneyInput, toCode } from '../../../../utils/productEditor';

const FIELDS = ['priceMinor', 'compareAtPriceMinor', 'initialStock', 'reorderPoint', 'weightGrams'];
const LABELS = { priceMinor: 'price', compareAtPriceMinor: 'compareAt', initialStock: 'stock', reorderPoint: 'reorder', weightGrams: 'weight' };

function VariantBuilder({ productCode, onChange, error, disabled = false }) {
  const { t, language } = useLanguage();
  const [sizes, setSizes] = useState(['S', 'M', 'L']);
  const [sizeDraft, setSizeDraft] = useState('');
  const [colors, setColors] = useState([COLOR_PRESETS[0]]);
  const [colorDraft, setColorDraft] = useState('');
  const [rows, setRows] = useState({});
  const [bulk, setBulk] = useState({ priceMinor: '', compareAtPriceMinor: '', initialStock: '', reorderPoint: '', weightGrams: '' });
  const [advanced, setAdvanced] = useState(false);
  const fields = advanced ? FIELDS : FIELDS.slice(0, 3);
  const combos = sizes.flatMap(size => colors.length ? colors.map(color => ({ size, color })) : [{ size, color: null }]);
  const keyOf = combo => `${toCode(combo.size)}|${combo.color ? toCode(combo.color.label) : ''}`;
  const rowOf = combo => ({
    sellerSku: `${toCode(productCode || 'SP')}-${toCode(combo.size)}${combo.color ? `-${toCode(combo.color.label)}` : ''}`,
    priceMinor: '', compareAtPriceMinor: '', initialStock: '', reorderPoint: '5', weightGrams: '300',
    ...rows[keyOf(combo)],
  });

  useEffect(() => {
    const options = [{ type: 'SIZE', displayName: t('seller.productForm.size'), sortOrder: 0,
      values: sizes.map((s, i) => ({ code: toCode(s), label: s, hexColor: null, sortOrder: i })) }];
    if (colors.length) options.push({ type: 'COLOR', displayName: t('seller.productForm.color'), sortOrder: 1,
      values: colors.map((c, i) => ({ code: toCode(c.label), label: c.label, hexColor: c.hex ?? null, sortOrder: i })) });
    onChange({ options, variants: combos.map(combo => {
      const row = rowOf(combo);
      return {
        sellerSku: row.sellerSku.trim(), barcode: null,
        selections: { SIZE: toCode(combo.size), ...(combo.color ? { COLOR: toCode(combo.color.label) } : {}) },
        priceMinor: Number(row.priceMinor) || 0,
        compareAtPriceMinor: row.compareAtPriceMinor !== '' ? Number(row.compareAtPriceMinor) : null,
        weightGrams: row.weightGrams === '' ? 0 : Number(row.weightGrams),
        initialStock: Number(row.initialStock) || 0, reorderPoint: Number(row.reorderPoint) || 0,
      };
    }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- derived matrix depends on these editable inputs
  }, [sizes, colors, rows, productCode, language]);

  const setCell = (combo, key, value) => setRows(current => ({ ...current, [keyOf(combo)]: { ...rowOf(combo), [key]: value } }));
  const applyAll = () => setRows(current => {
    const next = { ...current };
    combos.forEach(combo => {
      const row = rowOf(combo);
      next[keyOf(combo)] = { ...row, ...Object.fromEntries(fields.filter(key => bulk[key] !== '').map(key => [key, bulk[key]])) };
    });
    return next;
  });
  const addSize = () => {
    const value = sizeDraft.trim().slice(0, 100);
    if (value && sizes.length < 100 && !sizes.some(s => toCode(s) === toCode(value))) setSizes([...sizes, value]);
    setSizeDraft('');
  };
  const toggleColor = color => setColors(current => current.some(c => toCode(c.label) === toCode(color.label))
    ? current.filter(c => toCode(c.label) !== toCode(color.label)) : [...current, color]);
  const addColor = () => {
    const label = colorDraft.trim().slice(0, 100);
    if (label && colors.length < 100 && !colors.some(c => toCode(c.label) === toCode(label))) {
      setColors([...colors, { label, hex: guessColorHex(label) }]);
    }
    setColorDraft('');
  };
  const cell = (key, value, change, label) => (
    <input className="cell-input" inputMode="numeric" disabled={disabled} value={key.includes('Price') || key === 'priceMinor' ? moneyInput(value) : value}
      aria-label={`${label} — ${t(`seller.productForm.${LABELS[key]}`)}`} onChange={e => change(digits(e.target.value))} />
  );

  return (
    <fieldset className="variant-builder product-fieldset" disabled={disabled}>
      <div className="variant-builder__option">
        <p className="field__label">{t('seller.productForm.size')}</p>
        <div className="tag-input">
          {sizes.map(size => <span key={size} className="tag-input__tag">{size}
            <button type="button" aria-label={`${t('common.delete')} ${size}`} disabled={sizes.length === 1} onClick={() => setSizes(sizes.filter(s => s !== size))}><Icon name="close" size={12} /></button>
          </span>)}
          <input value={sizeDraft} placeholder={t('seller.productForm.addSize')} aria-label={t('seller.productForm.addSize')}
            onChange={e => setSizeDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSize(); } }} onBlur={addSize} />
        </div>
      </div>

      <div className="variant-builder__option">
        <p className="field__label">{t('seller.productForm.color')}</p>
        <p className="field__hint">{t('seller.productForm.colorPaletteHint')}</p>
        <div className="color-palette">
          {COLOR_PRESETS.map(color => {
            const selected = colors.some(c => toCode(c.label) === toCode(color.label));
            return <button type="button" key={color.label} className={`color-palette__choice ${selected ? 'is-selected' : ''}`} aria-pressed={selected} onClick={() => toggleColor(color)}>
              <span className="tag-input__swatch" style={{ background: color.hex }} aria-hidden="true" />
              {language === 'en' ? color.en : color.label}{selected && <Icon name="check" size={14} />}
            </button>;
          })}
        </div>
        <div className="tag-input">
          {colors.map(color => <span key={color.label} className="tag-input__tag">
            <span className="tag-input__swatch" style={{ background: color.hex ?? 'var(--color-surface-muted)' }} aria-hidden="true" />{color.label}
            <button type="button" aria-label={`${t('common.delete')} ${color.label}`} onClick={() => toggleColor(color)}><Icon name="close" size={12} /></button>
          </span>)}
          <input value={colorDraft} placeholder={t('seller.productForm.customColor')} aria-label={t('seller.productForm.customColor')}
            onChange={e => setColorDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addColor(); } }} />
          <button type="button" className="text-btn" onClick={addColor}>{t('seller.productForm.add')}</button>
        </div>
        <p className="field__hint">{t('seller.productForm.colorOptional')}</p>
      </div>

      <div className="product-price-heading">
        <div><h3>{t('seller.productForm.priceTable')}</h3><p className="field__hint">{t('seller.productForm.priceTableHint')}</p></div>
        <label className="product-check"><input type="checkbox" checked={advanced} onChange={e => setAdvanced(e.target.checked)} />{t('seller.productForm.advancedColumns')}</label>
      </div>
      <div className="product-bulk">
        {fields.map(key => <label key={key}><span>{t(`seller.productForm.${LABELS[key]}`)}</span>{cell(key, bulk[key], value => setBulk({ ...bulk, [key]: value }), t('seller.productForm.applyAll'))}</label>)}
        <button type="button" className="btn btn--outline" onClick={applyAll}>{t('seller.productForm.applyAll')}</button>
        <p className="field__hint">{t('seller.productForm.bulkHint')}</p>
      </div>
      <div className="seller-table-wrap variant-builder__table" tabIndex={0} role="region" aria-label={t('seller.productForm.priceTable')}>
        <table className={`seller-table product-price-table ${advanced ? 'product-price-table--advanced' : ''}`}>
          <thead><tr><th>{t('seller.productForm.variant')}</th><th>SKU</th>{fields.map(key => <th key={key}>{t(`seller.productForm.${LABELS[key]}`)}</th>)}</tr></thead>
          <tbody>{combos.map(combo => { const row = rowOf(combo); const label = `${combo.size}${combo.color ? ` / ${combo.color.label}` : ''}`;
            return <tr key={keyOf(combo)}><th scope="row"><strong>{combo.size}</strong>{combo.color && <span className="cell-sub"><span className="tag-input__swatch" style={{ background: combo.color.hex ?? 'transparent' }} /> {combo.color.label}</span>}</th>
              <td><input className="cell-input cell-input--sku" maxLength={100} value={row.sellerSku} aria-label={`SKU — ${label}`} onChange={e => setCell(combo, 'sellerSku', e.target.value)} /></td>
              {fields.map(key => <td key={key}>{cell(key, row[key], value => setCell(combo, key, value), label)}</td>)}
            </tr>;
          })}</tbody>
        </table>
      </div>
      {error && <p className="field__error" role="alert"><Icon name="alert" size={16} />{error}</p>}
    </fieldset>
  );
}

export default VariantBuilder;
