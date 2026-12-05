import { UserRole, UserStatus } from '../generated/prisma/enums';

/**
 * TTW-315: who may invite, list and revoke admin invitations.
 *
 * INTERIM RULE: any ADMIN may. The owner has said that, in the long run, not every admin should
 * be able to; a roles-and-permissions ticket will replace this body with a permission check.
 * Every invitation entry point calls this function, so that change happens in one place. Until
 * then the mitigations are: the inviter is emailed when the invitation is accepted, every step is
 * audited, and the new account is visible and removable in the admins list.
 */
export function canInviteAdmins(actor: { role: UserRole }): boolean {
  return actor.role === UserRole.ADMIN;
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
