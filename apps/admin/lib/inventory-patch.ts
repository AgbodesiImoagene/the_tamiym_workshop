import type { AdminVariantInventory } from '@/lib/products';

/**
 * TTW-328: what the "Save inventory" button sends. Only the fields the admin changed, so a
 * page loaded before a sale cannot put old figures back. A new stock figure always comes with
 * `expectedStockOnHand`, the figure the page showed, so the API can refuse it if the stock
 * has moved since. `reserved` is never sent: open orders own it.
 */
export interface InventoryPatch {
  stockOnHand?: number;
  expectedStockOnHand?: number;
  lowStockThreshold?: number;
  trackInventory?: boolean;
  isAvailable?: boolean;
}

export interface InventoryForm {
  stockOnHand: string;
  lowStockThreshold: string;
  trackInventory: boolean;
  isAvailable: boolean;
}

export function buildInventoryPatch(
  saved: Pick<AdminVariantInventory, 'stockOnHand' | 'lowStockThreshold' | 'trackInventory'> | null,
  savedAvailable: boolean,
  form: InventoryForm
): InventoryPatch {
  const savedStock = saved?.stockOnHand ?? 0;
  const patch: InventoryPatch = {};

  const stock = parseInt(form.stockOnHand, 10);
  if (Number.isFinite(stock) && stock !== savedStock) {
    patch.stockOnHand = stock;
    patch.expectedStockOnHand = savedStock;
  }
  const threshold = parseInt(form.lowStockThreshold, 10);
  if (Number.isFinite(threshold) && threshold !== (saved?.lowStockThreshold ?? 0)) {
    patch.lowStockThreshold = threshold;
  }
  if (form.trackInventory !== (saved?.trackInventory ?? true)) {
    patch.trackInventory = form.trackInventory;
  }
  if (form.isAvailable !== savedAvailable) {
    patch.isAvailable = form.isAvailable;
  }
  return patch;
}
