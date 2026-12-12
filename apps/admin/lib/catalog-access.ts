/**
 * TTW-323: which catalog, price and stock controls the signed-in admin is offered. The API refuses
 * the calls anyway (`catalog.manage`, `pricing.manage`, `inventory.manage`): this only hides what
 * would be refused. While the permissions are loading or failed to load (`loaded` false) nothing
 * is granted. Reads stay open to every admin, so no screen is hidden, only its write controls.
 */
export interface CatalogAccess {
  canManageCatalog: boolean;
  canManagePricing: boolean;
  canManageStock: boolean;
  /**
   * The variant "available" checkbox: both the variant update (catalog) and the stock update
   * (inventory) write it, so either right is enough.
   */
  canToggleAvailability: boolean;
}

export function catalogAccess(held: ReadonlySet<string>, loaded: boolean): CatalogAccess {
  const canManageCatalog = loaded && held.has('catalog.manage');
  const canManagePricing = loaded && held.has('pricing.manage');
  const canManageStock = loaded && held.has('inventory.manage');
  return {
    canManageCatalog,
    canManagePricing,
    canManageStock,
    canToggleAvailability: canManageCatalog || canManageStock,
  };
}

/** The state of the permission check, so a failed check is never shown as "read only". */
export type CatalogAccessState = 'loading' | 'error' | 'ready';

export function catalogAccessState(query: {
  isLoading: boolean;
  isError: boolean;
}): CatalogAccessState {
  if (query.isLoading) return 'loading';
  if (query.isError) return 'error';
  return 'ready';
}
