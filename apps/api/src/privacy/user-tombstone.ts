import { Prisma } from '../generated/prisma/client';
import { UserStatus } from '../generated/prisma/enums';

/**
 * TTW-320: the one place that turns a `User` row into a tombstone. Shared by the privacy erasure
 * (TTW-262) and by the deletion of an admin account, so the two never drift apart.
 *
 * Both helpers run inside the caller's transaction and never open their own.
 */

/** The address a deleted account is renamed to. It is unique per user and can never receive mail. */
export function tombstoneEmailFor(userId: string): string {
  return `deleted_${userId}@privacy.invalid`;
}

/**
 * Disables sign-in and removes the personal data of the row itself: status `DELETED`, tombstone
 * email (which frees the real address), no password, anonymised name, no phone, no avatar.
 * The row stays, so audit entries, `invitedBy` links and other references remain valid.
 *
 * @returns the key of the profile picture the row referenced, to delete from the object store
 *   once the transaction has committed (null when there was none).
 */
export async function tombstoneUserRowTx(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<string | null> {
  const row = await tx.user.findUnique({
    where: { id: userId },
    select: { avatarKey: true },
  });
  await tx.user.update({
    where: { id: userId },
    data: {
      status: UserStatus.DELETED,
      email: tombstoneEmailFor(userId),
      passwordHash: null,
      firstName: 'Deleted',
      lastName: 'User',
      phone: null,
      emailVerifiedAt: null,
      avatarKey: null,
      // TTW-317: a deleted admin holds no role, so the role can be edited or deleted again.
      adminRoleId: null,
    },
  });
  return row?.avatarKey ?? null;
}

/**
 * Removes every way back in, apart from sessions (the caller revokes those): one-time tokens
 * (reset and verification links), the second factor with its recovery codes, and linked OAuth
 * accounts.
 */
export async function deleteLoginCredentialsTx(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.authToken.deleteMany({ where: { userId } });
  await tx.adminMfaRecoveryCode.deleteMany({ where: { userId } });
  await tx.adminMfaCredential.deleteMany({ where: { userId } });
  await tx.userOAuthAccount.deleteMany({ where: { userId } });
}
