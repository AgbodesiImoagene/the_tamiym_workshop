'use client';

import { useQuery } from '@tanstack/react-query';
import { getMyAdminPermissions } from './dashboard';

/**
 * TTW-317: what the signed-in admin may do, read from the API on each visit. Hiding a control is a
 * convenience only: the API refuses the call anyway. While loading or on error nothing is granted.
 */
export function useMyAdminPermissions() {
  const query = useQuery({
    queryKey: ['admin-my-permissions'],
    queryFn: () => getMyAdminPermissions(),
    staleTime: 0,
  });
  const held = new Set(query.data?.permissions ?? []);
  return {
    isLoading: query.isLoading,
    isError: query.isError,
    can: (code: string) => held.has(code),
    held,
    refetch: query.refetch,
  };
}

/** True when `role` carries only permissions the admin holds (the API refuses anything else). */
export function canGiveRole(held: ReadonlySet<string>, rolePermissions: readonly string[]) {
  return rolePermissions.every((code) => held.has(code));
}
