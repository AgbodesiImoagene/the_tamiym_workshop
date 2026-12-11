/** TTW-323: which catalog, price and stock controls an admin is offered, from the permissions the API reports. */
import { catalogAccess, catalogAccessState } from '@/lib/catalog-access';

const held = (...codes: string[]) => new Set(codes);
const NOTHING = {
  canManageCatalog: false,
  canManagePricing: false,
  canManageStock: false,
  canToggleAvailability: false,
};

describe('catalogAccess', () => {
  it('offers nothing while the permissions are loading or failed to load', () => {
    expect(
      catalogAccess(held('catalog.manage', 'pricing.manage', 'inventory.manage'), false)
    ).toEqual(NOTHING);
  });

  it('offers nothing without any catalog right', () => {
    expect(catalogAccess(held('admins.invite', 'orders.view'), true)).toEqual(NOTHING);
  });

  it('catalog only: catalog controls and availability, no price, no stock', () => {
    expect(catalogAccess(held('catalog.manage'), true)).toEqual({
      ...NOTHING,
      canManageCatalog: true,
      canToggleAvailability: true,
    });
  });

  it('pricing only: price controls, nothing else', () => {
    expect(catalogAccess(held('pricing.manage'), true)).toEqual({
      ...NOTHING,
      canManagePricing: true,
    });
  });

  it('stock only: stock controls and availability, no catalog, no price', () => {
    expect(catalogAccess(held('inventory.manage'), true)).toEqual({
      ...NOTHING,
      canManageStock: true,
      canToggleAvailability: true,
    });
  });

  it('pricing and stock without catalog: availability comes from the stock right', () => {
    expect(catalogAccess(held('pricing.manage', 'inventory.manage'), true)).toEqual({
      canManageCatalog: false,
      canManagePricing: true,
      canManageStock: true,
      canToggleAvailability: true,
    });
  });

  it('all three rights: everything', () => {
    expect(
      catalogAccess(held('catalog.manage', 'pricing.manage', 'inventory.manage'), true)
    ).toEqual({
      canManageCatalog: true,
      canManagePricing: true,
      canManageStock: true,
      canToggleAvailability: true,
    });
  });
});

describe('catalogAccessState', () => {
  it('is loading while the check runs', () => {
    expect(catalogAccessState({ isLoading: true, isError: false })).toBe('loading');
  });

  it('is error when the check failed, never read-only', () => {
    expect(catalogAccessState({ isLoading: false, isError: true })).toBe('error');
  });

  it('is ready once the permissions are known', () => {
    expect(catalogAccessState({ isLoading: false, isError: false })).toBe('ready');
  });
});
