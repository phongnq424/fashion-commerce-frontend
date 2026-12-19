import { useEffect, useState } from 'react';
import Icon from '../../../../components/common/Icon';
import { useLanguage } from '../../../../hooks/useLanguage';
import ProductOptionFields from './ProductOptionFields';
import PackagingFields from './PackagingFields';
import { COLOR_PRESETS, DEFAULT_PACKAGING, decimalInput, digits, moneyInput, packagingRequest, toCode } from '../../../../utils/productEditor';

const FIELDS = ['priceMinor', 'compareAtPriceMinor', 'initialStock', 'reorderPoint', 'weightGrams', 'lengthCm', 'widthCm', 'heightCm'];
const LABELS = { priceMinor: 'price', compareAtPriceMinor: 'compareAt', initialStock: 'stock', reorderPoint: 'reorder', weightGrams: 'weight', lengthCm: 'lengthCm', widthCm: 'widthCm', heightCm: 'heightCm' };

function VariantBuilder({ productCode, onChange, error, disabled = false }) {
  const { t, language } = useLanguage();
  const [sizes, setSizes] = useState(['S', 'M', 'L'].map(label => ({ code: label, label, hexColor: null })));
  const [colors, setColors] = useState([{ code: toCode(COLOR_PRESETS[0].label), label: COLOR_PRESETS[0].label, hexColor: COLOR_PRESETS[0].hex }]);
  const [rows, setRows] = useState({});
  const [packaging, setPackaging] = useState(DEFAULT_PACKAGING);
  const [bulk, setBulk] = useState({ priceMinor: '', compareAtPriceMinor: '', initialStock: '', reorderPoint: '', weightGrams: '', lengthCm: '', widthCm: '', heightCm: '' });
  const [advanced, setAdvanced] = useState(false);
  const fields = advanced ? FIELDS : FIELDS.slice(0, 3);
  const combos = sizes.flatMap(size => colors.length ? colors.map(color => ({ size, color })) : [{ size, color: null }]);
  const keyOf = combo => `${combo.size.code}|${combo.color?.code ?? ''}`;
  const rowOf = combo => ({
    sellerSku: `${toCode(productCode || 'SP')}-${combo.size.code}${combo.color ? `-${combo.color.code}` : ''}`,
    priceMinor: '', compareAtPriceMinor: '', initialStock: '', reorderPoint: '5', ...packaging,
    ...rows[keyOf(combo)],
  });

  const options = [
    { type: 'SIZE', displayName: t('seller.productForm.size'), sortOrder: 0, values: sizes.map((value, sortOrder) => ({ ...value, sortOrder })) },
    ...(colors.length ? [{ type: 'COLOR', displayName: t('seller.productForm.color'), sortOrder: 1, values: colors.map((value, sortOrder) => ({ ...value, sortOrder })) }] : []),
  ];

  useEffect(() => {
    onChange({ options, variants: combos.map(combo => {
      const row = rowOf(combo);
      return {
        sellerSku: row.sellerSku.trim(), barcode: null,
        selections: { SIZE: combo.size.code, ...(combo.color ? { COLOR: combo.color.code } : {}) },
        priceMinor: Number(row.priceMinor) || 0,
        compareAtPriceMinor: row.compareAtPriceMinor !== '' ? Number(row.compareAtPriceMinor) : null,
        ...packagingRequest(row),
        initialStock: Number(row.initialStock) || 0, reorderPoint: Number(row.reorderPoint) || 0,
      };
    }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- derived matrix depends on these editable inputs
  }, [sizes, colors, rows, packaging, productCode, language]);

  const setCell = (combo, key, value) => setRows(current => ({ ...current, [keyOf(combo)]: { ...current[keyOf(combo)], [key]: value } }));
  const applyAll = () => setRows(current => {
    const next = { ...current };
    combos.forEach(combo => {
      const row = current[keyOf(combo)] ?? {};
      next[keyOf(combo)] = { ...row, ...Object.fromEntries(fields.filter(key => bulk[key] !== '').map(key => [key, bulk[key]])) };
    });
    return next;
  });
  const changeValues = (type, change) => (type === 'SIZE' ? setSizes : setColors)(change);
  const cell = (key, value, change, label) => (
    <input className="cell-input" inputMode="numeric" disabled={disabled} value={key.includes('Price') || key === 'priceMinor' ? moneyInput(value) : value}
      aria-label={`${label} — ${t(`seller.productForm.${LABELS[key]}`)}`} onChange={e => { const next = e.target.value.replace(',', '.'); if (key.endsWith('Cm')) { if (decimalInput(next)) change(next); } else change(digits(next)); }} />
  );

  return (
    <fieldset className="variant-builder product-fieldset" disabled={disabled}>
      <ProductOptionFields options={options} disabled={disabled}
        onAdd={(type, value) => changeValues(type, current => [...current, value])}
        onUpdate={(type, original, value) => changeValues(type, current => current.map(item => item.code === original.code ? value : item))}
        onRemove={(type, value) => changeValues(type, current => current.filter(item => item.code !== value.code))} />

      <PackagingFields value={packaging} onChange={(key, value) => setPackaging(current => ({ ...current, [key]: value }))} />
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
          <tbody>{combos.map(combo => { const row = rowOf(combo); const label = `${combo.size.label}${combo.color ? ` / ${combo.color.label}` : ''}`;
            return <tr key={keyOf(combo)}><th scope="row"><strong>{combo.size.label}</strong>{combo.color && <span className="cell-sub"><span className="tag-input__swatch" style={{ background: combo.color.hexColor ?? 'transparent' }} /> {combo.color.label}</span>}</th>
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
