'use client';

import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { catalogAccess, catalogAccessState } from '@/lib/catalog-access';

/** TTW-323: the catalog, price and stock controls the signed-in admin is offered (see `catalogAccess`). */
export function useCatalogAccess() {
  const permissions = useMyAdminPermissions();
  const state = catalogAccessState(permissions);
  return {
    ...catalogAccess(permissions.held, state === 'ready'),
    state,
    retry: () => {
      void permissions.refetch();
    },
  };
}
