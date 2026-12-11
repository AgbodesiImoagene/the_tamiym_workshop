'use client';

import { useQuery } from '@tanstack/react-query';
import { getAdminRoles, getMyAdminPermissions } from './dashboard';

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

/** The admin roles with their permissions, shared by every screen that offers or judges a role. */
export function useAdminRoles() {
  return useQuery({ queryKey: ['admin-roles'], queryFn: () => getAdminRoles() });
}

/**
 * True when someone holding `roleId` is not above the signed-in admin. Unknown (the roles are not
 * loaded) is false, so no action is offered on a guess; no role at all carries nothing.
 */
export function isWithinReach(
  held: ReadonlySet<string>,
  roles: ReadonlyArray<{ id: string; permissions: string[] }> | undefined,
  roleId: string | null | undefined
) {
  if (!roles) return false;
  if (!roleId) return true;
  const role = roles.find((r) => r.id === roleId);
  return role ? canGiveRole(held, role.permissions) : false;
}
