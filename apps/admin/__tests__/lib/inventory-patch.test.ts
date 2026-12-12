/** TTW-328: the inventory form sends only what changed, never `reserved`. */
import { buildInventoryPatch } from '@/lib/inventory-patch';

const saved = { stockOnHand: 10, lowStockThreshold: 2, trackInventory: true };
const unchanged = {
  stockOnHand: '10',
  lowStockThreshold: '2',
  trackInventory: true,
  isAvailable: true,
};

describe('buildInventoryPatch', () => {
  it('sends nothing when nothing changed', () => {
    expect(buildInventoryPatch(saved, true, unchanged)).toEqual({});
  });

  it('sends only the threshold when only the threshold changed (no stock figure)', () => {
    expect(buildInventoryPatch(saved, true, { ...unchanged, lowStockThreshold: '4' })).toEqual({
      lowStockThreshold: 4,
    });
  });

  it('sends the new stock with the figure the page showed', () => {
    expect(buildInventoryPatch(saved, true, { ...unchanged, stockOnHand: '25' })).toEqual({
      stockOnHand: 25,
      expectedStockOnHand: 10,
    });
  });

  it('expects 0 for a variant that has no stock row yet', () => {
    expect(
      buildInventoryPatch(null, true, {
        stockOnHand: '8',
        lowStockThreshold: '0',
        trackInventory: true,
        isAvailable: true,
      })
    ).toEqual({ stockOnHand: 8, expectedStockOnHand: 0 });
  });

  it('sends the tracking flag and availability only when they changed', () => {
    expect(
      buildInventoryPatch(saved, true, { ...unchanged, trackInventory: false, isAvailable: false })
    ).toEqual({ trackInventory: false, isAvailable: false });
  });

  it('ignores an unreadable number instead of sending NaN', () => {
    expect(buildInventoryPatch(saved, true, { ...unchanged, stockOnHand: '' })).toEqual({});
  });

  it('never carries a reserved field', () => {
    const patch = buildInventoryPatch(saved, true, { ...unchanged, stockOnHand: '12' });
    expect(Object.keys(patch)).not.toContain('reserved');
  });
});
