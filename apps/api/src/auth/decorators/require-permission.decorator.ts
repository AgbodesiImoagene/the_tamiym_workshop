import { SetMetadata } from '@nestjs/common';
import type { AdminPermission } from '../admin-permissions';

export const REQUIRED_PERMISSION_KEY = 'requiredAdminPermission';

/**
 * TTW-317: the admin permission a route needs, on top of `@Roles(ADMIN)`. Enforced by the global
 * `PermissionsGuard`, which reads the caller's permissions from the database on every request.
 */
export const RequirePermission = (permission: AdminPermission) =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission);
