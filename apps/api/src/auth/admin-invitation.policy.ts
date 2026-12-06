import { UserRole, UserStatus } from '../generated/prisma/enums';
import { missingPermissions } from './admin-permissions';

/**
 * TTW-317: replaces the interim `canInviteAdmins` (any ADMIN). Who may invite is the permission
 * `admins.invite`, checked by `@RequirePermission` on the routes and again in the service.
 *
 * Anti-escalation: an invitation can only carry a role whose permissions the inviter holds in full.
 */
export function canGrantRole(
  inviterHeld: ReadonlySet<string>,
  rolePermissions: readonly string[],
): boolean {
  return missingPermissions(inviterHeld, rolePermissions).length === 0;
}

/**
 * An invitation is only as trustworthy as the admin who sent it. Checked again when the link is
 * used: if the inviter has since been demoted, suspended or deleted (users are soft-deleted, so
 * the foreign key never clears), the link must not create a new ADMIN.
 */
export function isInviterStillEligible(
  inviter: { role: UserRole; status: UserStatus } | null | undefined,
): boolean {
  return (
    !!inviter &&
    inviter.role === UserRole.ADMIN &&
    inviter.status === UserStatus.ACTIVE
  );
}
