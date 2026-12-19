// Display server quotes only. The tariff and parcel consolidation are calculated by the backend.
export function shippingAmounts(order, carrierFeeMinor) {
  const merchandise = (order.items ?? []).reduce((sum, item) => sum + item.lineTotalMinor, 0);
  const buyerPaidMinor = Math.max(0, order.totalMinor - merchandise);
  return { buyerPaidMinor, carrierFeeMinor,
    sellerExtraMinor: carrierFeeMinor == null ? null : Math.max(0, carrierFeeMinor - buyerPaidMinor) };
}

export function parcelFromOrder(order, state, fallback) {
  const parcel = state?.parcel ?? order.shippingPlan;
  if (!parcel) return fallback;
  return { ...fallback, ...parcel,
    ...Object.fromEntries(['weightGram', 'lengthCm', 'widthCm', 'heightCm'].map(key => [key, String(parcel[key])])),
  };
}
