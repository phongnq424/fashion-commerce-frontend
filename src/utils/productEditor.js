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
    if (![variant.initialStock, variant.reorderPoint].every(n => Number.isInteger(n) && n >= 0 && n <= 2147483647)) return 'stock';
  }
  return null;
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
