import assert from 'node:assert/strict';
import test from 'node:test';
import { SHIPPING_MODES, applyCarrierEvent, runSettlement } from './shipping.js';

function fixture(mode) {
  const so = { id: 'so', shopId: 'shop', orderId: 'order', buyerId: 'buyer', status: 'SHIPPED', paymentMethod: 'COD',
    shopOrderNumber: 'SO-1', totalMinor: 100000, itemsSubtotalMinor: 80000, discountTotalMinor: 0,
    shipment: { id: 'shipment', providerMode: mode, requestState: 'CONFIRMED', status: 'IN_TRANSIT', events: [] } };
  return { so, db: { shopOrders: [so], orders: [{ id: 'order', payment: {} }], cod: [{ id: 'cod', shopOrderId: 'so', orderId: 'order', status: 'AWAITING_COLLECTION', expectedAmountMinor: 100000, version: 0, events: [] }],
    shops: [{ id: 'shop', ownerUserId: 'owner', settings: { returnWindowDays: 7 },
      finance: { settings: { platformFeeRateBp: 500 }, account: { availableBalanceMinor: 0, version: 0 } } }],
    returns: [], notifications: [], financeEntries: [], settlements: [] } };
}

for (const mode of ['MOCK', 'GHN_STAGING', 'MANUAL']) {
  test(`${mode}: delivery does not complete order, duplicate event is harmless and release credits the balance once`, () => {
    const { db, so } = fixture(mode);
    const event = { source: 'SIMULATOR', externalKey: 'event-1', providerStatus: 'DELIVERED' };
    assert.equal(applyCarrierEvent(db, so, event), 'APPLIED');
    assert.equal(so.status, 'DELIVERED');
    assert.equal(applyCarrierEvent(db, so, event), 'DUPLICATE');
    assert.equal(so.shipment.events.length, 1);
    if (mode === 'MANUAL') {
      // Real carrier: money is only "collected"; finance must reconcile the remittance by hand.
      assert.equal(db.cod[0].status, 'COLLECTED');
      assert.equal(runSettlement(db).released, 0);
      db.cod[0].status = 'RECONCILED';
    } else {
      // Simulated carrier has no real money: collected + remitted are recorded at once, nobody reconciles.
      assert.equal(db.cod[0].status, 'RECONCILED');
      assert.deepEqual(db.cod[0].events.map((e) => e.toStatus), ['COLLECTED', 'RECONCILED']);
      assert.equal(db.cod[0].reconciledBy, null);
      assert.match(db.cod[0].reconciliationReference, /^SIMULATED-REMITTANCE:/);
    }
    assert.equal(runSettlement(db).released, 0);
    // Independently verified buyer receipt.
    so.status = 'COMPLETED';
    so.buyerReceivedConfirmedAt = new Date().toISOString();
    db.shippingDisputes = [{ shopOrderId: 'so', status: 'OPEN' }];
    assert.equal(runSettlement(db).released, 0);
    db.shippingDisputes[0].status = 'RESOLVED';
    assert.equal(runSettlement(db).released, 1);
    assert.equal(runSettlement(db).released, 0);
    assert.equal(db.settlementReleases[0].ledgerMode, 'LEDGER');
    assert.deepEqual(db.financeEntries.map((e) => e.type).sort(), ['PLATFORM_FEE', 'SALE_CREDIT']);
    assert.equal(db.shops[0].finance.account.availableBalanceMinor, 100000 - 4000);
  });
}
test('all available adapters are sandbox', () => {
  assert.ok(SHIPPING_MODES.every((mode) => mode.sandbox));
});
