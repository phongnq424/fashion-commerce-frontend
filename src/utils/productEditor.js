export const COLOR_PRESETS = [
  { label: 'Đen', en: 'Black', hex: '#1b1b1b' },
  { label: 'Trắng', en: 'White', hex: '#ffffff' },
  { label: 'Xám', en: 'Grey', hex: '#8e8e93' },
  { label: 'Đỏ', en: 'Red', hex: '#c8292c' },
  { label: 'Cam', en: 'Orange', hex: '#f08a24' },
  { label: 'Vàng', en: 'Yellow', hex: '#f2c94c' },
  { label: 'Xanh lá', en: 'Green', hex: '#3f8f4f' },
  { label: 'Xanh dương', en: 'Blue', hex: '#2f6fd6' },
  { label: 'Xanh navy', en: 'Navy', hex: '#1f2a4d' },
  { label: 'Xanh da trời', en: 'Sky blue', hex: '#87bfff' },
  { label: 'Xanh rêu', en: 'Olive', hex: '#5b6b3a' },
  { label: 'Hồng', en: 'Pink', hex: '#ef8fb1' },
  { label: 'Tím', en: 'Purple', hex: '#7b4fa3' },
  { label: 'Nâu', en: 'Brown', hex: '#7a5233' },
  { label: 'Be', en: 'Beige', hex: '#d9c3a0' },
  { label: 'Kem', en: 'Cream', hex: '#f3ead3' },
];

export const toCode = (text) => String(text).normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toUpperCase()
  .replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'X';

export const digits = (value) => String(value ?? '').replace(/\D/g, '');
export const moneyInput = (value) => digits(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function optionValueError(values, candidate, exceptCode) {
  const label = candidate.label.trim();
  if (!label) return 'labelRequired';
  if (values.some(value => value.code !== exceptCode
    && (value.code.toUpperCase() === candidate.code.toUpperCase()
      || toCode(value.label) === toCode(label)))) return 'duplicated';
  if (!exceptCode && values.length >= 100) return 'limit';
  return null;
}

export function presetOptionValue(values, preset) {
  return values.find(value => [preset.label, preset.en].some(label => toCode(value.label) === toCode(label)));
}

/** Mọi tổ hợp size × màu của sản phẩm chưa có SKU (kể cả SKU đang tắt cũng tính là đã có). */
export function missingSelections(product) {
  const combinations = product.options.reduce((rows, option) => rows.flatMap(row =>
    option.values.map(value => ({ ...row, [option.type]: value.code }))), [{}]);
  return combinations.filter(selections => !product.variants.some(variant =>
    product.options.every(option => variant.selections?.[option.type] === selections[option.type])));
}

export function firstUnusedSelections(product) {
  return missingSelections(product)[0] ?? null;
}

export const selectionsKey = (selections) => Object.keys(selections).sort().map(type => `${type}=${selections[type]}`).join('|');

/** SKU gợi ý: <mã sản phẩm>-<SIZE>-<MÀU>, theo tên hiển thị của từng giá trị. */
export function suggestVariantSku(product, selections, fallback) {
  const prefix = toCode(product.sellerProductCode || String(fallback || 'SP').split('-')[0]);
  const parts = product.options.map((o) => o.values.find((v) => v.code === selections[o.type])?.label ?? selections[o.type]);
  return [prefix, ...parts.filter(Boolean).map(toCode)].join('-');
}

/**
 * Yêu cầu tạo SKU cho 1 tổ hợp mới: lấy giá, giá gốc, kiện hàng, mức cảnh báo từ SKU "gần" nhất
 * (cùng size, rồi cùng màu, rồi SKU đầu tiên); tồn kho ban đầu = 0 để người bán tự nhập.
 */
export function newVariantRequest(product, selections) {
  const shares = (type) => product.variants.find(v => v.status === 'ACTIVE' && v.selections?.[type] === selections[type])
    ?? product.variants.find(v => v.selections?.[type] === selections[type]);
  const template = shares('SIZE') ?? shares('COLOR') ?? product.variants.find(v => v.status === 'ACTIVE') ?? product.variants[0];
  const taken = new Set(product.variants.map(v => v.sellerSku.toUpperCase()));
  const base = suggestVariantSku(product, selections, template?.sellerSku);
  let sellerSku = base;
  for (let i = 2; taken.has(sellerSku.toUpperCase()); i += 1) sellerSku = `${base}-${i}`;
  return {
    sellerSku,
    barcode: null,
    selections,
    priceMinor: template.priceMinor,
    compareAtPriceMinor: template.compareAtPriceMinor ?? null,
    ...packagingRequest(packagingFromVariant(template)),
    initialStock: 0,
    reorderPoint: template.reorderPoint ?? 0,
  };
}

export const DEFAULT_PACKAGING = { weightGrams: '300', lengthCm: '30', widthCm: '20', heightCm: '3' };
export const decimalInput = (value) => /^\d*(?:\.\d?)?$/.test(String(value).replace(',', '.'));

export function packagingFromVariant(variant = {}) {
  return {
    weightGrams: String(variant.weightGrams ?? 300),
    lengthCm: String((variant.lengthMm ?? 300) / 10),
    widthCm: String((variant.widthMm ?? 200) / 10),
    heightCm: String((variant.heightMm ?? 30) / 10),
  };
}

export function packagingRequest(form) {
  return { weightGrams: Number(form.weightGrams),
    ...Object.fromEntries(['length', 'width', 'height'].map(key => [
      `${key}Mm`, Math.round(Number(form[`${key}Cm`]) * 10),
    ])) };
}

export function packagingError(form) {
  const { weightGrams, ...dimensions } = packagingRequest(form);
  if (!Number.isInteger(weightGrams) || weightGrams < 1 || weightGrams > 1000000) return 'weight';
  if (!['length', 'width', 'height'].every(key => {
    const raw = Number(form[`${key}Cm`]);
    return Number.isFinite(raw) && raw > 0 && raw <= 200 && Number.isInteger(raw * 10);
  }) || !Object.values(dimensions).every(n => Number.isInteger(n) && n >= 1 && n <= 2000)) return 'dimensions';
  return null;
}

export function priceError(row) {
  const price = Number(row.priceMinor);
  if (row.priceMinor === '' || row.priceMinor == null || !Number.isSafeInteger(price) || price <= 0 || price > 1e12) return 'price';
  if (row.compareAtPriceMinor !== '' && row.compareAtPriceMinor != null) {
    const compare = Number(row.compareAtPriceMinor);
    if (!Number.isSafeInteger(compare) || compare < price) return 'comparePrice';
  }
  return null;
}

export function validateVariantMatrix(matrix) {
  if (!matrix.variants.length || matrix.variants.length > 500) return 'variantCount';
  const skus = new Set();
  for (const variant of matrix.variants) {
    const sku = variant.sellerSku.trim().toUpperCase();
    if (!sku || sku.length > 100 || skus.has(sku)) return 'skuDuplicated';
    skus.add(sku);
    const price = priceError(variant);
    if (price) return price;
    if (!Number.isInteger(variant.weightGrams) || variant.weightGrams < 1 || variant.weightGrams > 1000000) return 'weight';
    if (![variant.lengthMm, variant.widthMm, variant.heightMm].every(n => Number.isInteger(n) && n >= 1 && n <= 2000)) return 'dimensions';
    if (![variant.initialStock, variant.reorderPoint].every(n => Number.isInteger(n) && n >= 0 && n <= 2147483647)) return 'stock';
  }
  return null;
}

// ---------- BẢNG SỬA NHANH SKU (form sửa sản phẩm) ----------
export const STOCK_FIELDS = ['quantityOnHand', 'reorderPoint'];
const PACKAGING_FIELDS = ['weightGrams', 'lengthCm', 'widthCm', 'heightCm'];
const MAX_INT = 2147483647;

/** Giá trị gốc của 1 SKU dưới dạng chuỗi như trong ô nhập. */
export function variantCells(variant) {
  return {
    sellerSku: variant.sellerSku,
    priceMinor: String(variant.priceMinor),
    compareAtPriceMinor: variant.compareAtPriceMinor == null ? '' : String(variant.compareAtPriceMinor),
    quantityOnHand: String(variant.quantityOnHand),
    reorderPoint: String(variant.reorderPoint ?? 0),
    ...packagingFromVariant(variant),
    active: variant.status === 'ACTIVE',
  };
}

/** Các ô đã đổi so với dữ liệu thật: { [variantId]: { field: value } } (bỏ ô sửa rồi trả về như cũ). */
export function changedCells(product, edits) {
  const result = {};
  for (const variant of product.variants) {
    const original = variantCells(variant);
    const changed = Object.fromEntries(Object.entries(edits[variant.id] ?? {})
      .filter(([key, value]) => key in original && value !== original[key]));
    if (Object.keys(changed).length) result[variant.id] = changed;
  }
  return result;
}

/** Sắp xếp SKU giống form tạo sản phẩm: theo thứ tự size, rồi thứ tự màu. */
export function sortVariants(product) {
  const rank = (type, code) => {
    const values = product.options.find(o => o.type === type)?.values ?? [];
    const index = values.findIndex(v => v.code === code);
    return index < 0 ? values.length : index;
  };
  return [...product.variants].sort((a, b) => rank('SIZE', a.selections?.SIZE) - rank('SIZE', b.selections?.SIZE)
    || rank('COLOR', a.selections?.COLOR) - rank('COLOR', b.selections?.COLOR));
}

const wholeNumber = (value) => /^\d+$/.test(String(value)) && Number(value) <= MAX_INT;

/**
 * Từ các ô đã sửa -> 2 yêu cầu lưu (SKU và tồn kho) + lỗi từng ô.
 * errors: { [variantId]: { field: i18nKey } } — có lỗi thì không gửi gì.
 */
export function quickEditRequests(product, edits) {
  const changed = changedCells(product, edits);
  const variants = [];
  const inventory = [];
  const errors = {};
  const fail = (id, field, key) => { errors[id] = { ...errors[id], [field]: key }; };
  const finalSku = new Map(product.variants.map(v => [v.id, (changed[v.id]?.sellerSku ?? v.sellerSku).trim().toUpperCase()]));
  for (const variant of product.variants) {
    const diff = changed[variant.id];
    if (!diff) continue;
    const row = { ...variantCells(variant), ...diff };
    const item = { variantId: variant.id };
    if ('priceMinor' in diff || 'compareAtPriceMinor' in diff) {
      const error = priceError(row);
      if (error) fail(variant.id, error === 'price' ? 'priceMinor' : 'compareAtPriceMinor', `seller.productForm.validation.${error}`);
      item.price = { priceMinor: Number(row.priceMinor), compareAtPriceMinor: row.compareAtPriceMinor === '' ? null : Number(row.compareAtPriceMinor) };
    }
    if ('sellerSku' in diff) {
      const sku = row.sellerSku.trim();
      if (!sku) fail(variant.id, 'sellerSku', 'seller.variantTable.skuRequired');
      else if ([...finalSku].some(([id, other]) => id !== variant.id && other === sku.toUpperCase())) fail(variant.id, 'sellerSku', 'seller.variantTable.skuTaken');
      item.sellerSku = sku;
    }
    if (PACKAGING_FIELDS.some(key => key in diff)) {
      const error = packagingError(row);
      if (error === 'weight') fail(variant.id, 'weightGrams', 'seller.productForm.validation.weight');
      if (error === 'dimensions') ['lengthCm', 'widthCm', 'heightCm'].forEach(key => fail(variant.id, key, 'seller.productForm.validation.dimensions'));
      Object.assign(item, packagingRequest(row));
    }
    if ('active' in diff) item.status = row.active ? 'ACTIVE' : 'INACTIVE';
    if (Object.keys(item).length > 1) variants.push(item);
    if (STOCK_FIELDS.some(key => key in diff)) {
      if (!wholeNumber(row.quantityOnHand)) fail(variant.id, 'quantityOnHand', 'seller.productForm.validation.stock');
      else if (Number(row.quantityOnHand) < variant.quantityReserved) fail(variant.id, 'quantityOnHand', 'seller.products.errors.belowReserved');
      if (!wholeNumber(row.reorderPoint)) fail(variant.id, 'reorderPoint', 'seller.productForm.validation.stock');
      inventory.push({ variantId: variant.id, quantityOnHand: Number(row.quantityOnHand), expectedQuantityOnHand: variant.quantityOnHand, reorderPoint: Number(row.reorderPoint) });
    }
  }
  return { variants, inventory, errors, count: Object.keys(changed).length };
}

/** Dán từ Excel/Google Sheets: các dòng cách nhau bởi xuống dòng, các cột bởi Tab. */
export function parseClipboardGrid(text) {
  const rows = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  return rows.map(row => row.split('\t').map(cell => cell.trim()));
}

/** Chuẩn hoá 1 ô dán vào: tiền/số nguyên bỏ "đ", dấu chấm ngăn cách; cm giữ 1 chữ số thập phân. */
export function cleanCell(field, value) {
  if (field === 'sellerSku') return value;
  if (field.endsWith('Cm')) return String(value).replace(',', '.').replace(/[^\d.]/g, '');
  return digits(value);
}

// New images belong to a colour value, rather than an arbitrary size/SKU.
// Read old SKU associations as well, so existing photos remain usable.
export function imageColorCode(image, product) {
  const values = product.options?.find(o => o.type === 'COLOR')?.values ?? [];
  if (image.colorValueId) return values.find(v => v.id === image.colorValueId)?.code ?? '';
  return product.variants?.find(v => v.id === image.variantId)?.selections?.COLOR ?? '';
}

export function imageColorValueId(colorCode, product) {
  if (!colorCode) return null;
  const color = product.options?.find(o => o.type === 'COLOR')?.values.find(v => v.code === colorCode);
  if (!color) throw new Error('PRODUCT_IMAGE_COLOR_INVALID');
  return color.id;
}
