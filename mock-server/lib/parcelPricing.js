import { fail } from './util.js';

// Keep the demo server consistent with backend ShippingPricing (VND, g and cm).
export function mockFee({ weightGram, lengthCm, widthCm, heightCm }) {
  const billable = Math.max(Number(weightGram), Math.ceil(lengthCm * widthCm * heightCm / 5));
  return 16500 + 2500 * Math.max(0, Math.ceil(billable / 500) - 1);
}

export function estimateShipping(carrierCode, items) {
  let weightGram = 100, volume = 0, lengthCm = 1, widthCm = 1, tallest = 1;
  for (const item of items) {
    const sides = ['lengthMm', 'widthMm', 'heightMm'].map((key, index) => {
      const mm = item[key] ?? [300, 200, 30][index];
      if (!Number.isInteger(mm) || mm < 1 || mm > 2000) fail(422, 'SHIPPING_PACKAGE_INVALID', 'Invalid product packaging');
      return Math.ceil(mm / 10);
    }).sort((a, b) => a - b);
    weightGram += item.weightGrams * item.quantity;
    volume += sides[0] * sides[1] * sides[2] * item.quantity;
    lengthCm = Math.max(lengthCm, sides[2]);
    widthCm = Math.max(widthCm, sides[1]);
    tallest = Math.max(tallest, sides[0]);
  }
  let heightCm = Math.max(tallest, Math.ceil(volume / (lengthCm * widthCm)));
  while (heightCm > Math.max(lengthCm, widthCm) && Math.min(lengthCm, widthCm) * 2 <= 200) {
    if (lengthCm <= widthCm) lengthCm *= 2;
    else widthCm *= 2;
    heightCm = Math.max(tallest, Math.ceil(volume / (lengthCm * widthCm)));
  }
  if (weightGram > 50000 || Math.max(lengthCm, widthCm, heightCm) > 200) {
    fail(422, 'SHIPPING_PARCEL_TOO_LARGE', 'Split the shop purchase into smaller orders');
  }
  const plan = { mode: 'MOCK', carrierCode, weightGram, lengthCm, widthCm, heightCm };
  return { ...plan, feeMinor: mockFee(plan) };
}
