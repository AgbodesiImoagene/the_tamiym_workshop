import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminMfaService } from '../auth/admin-mfa.service';
import { AdminPermissionsService } from '../auth/admin-permissions.service';
import {
  ROLE_MANAGEMENT_PERMISSION,
  missingPermissions,
} from '../auth/admin-permissions';
import {
  ADMIN_ROLE_CHANGE_LOCK_KEY,
  assertAnotherRoleManagerRemains,
  lockAdminRoleChanges,
} from './admin-roles.service';
import { OrganizerApplicationsService } from '../organizer/organizer-applications.service';
import {
  AuditAction,
  AuditSource,
  OrganizerApplicationStatus,
  TokenType,
  UserRole,
} from '../generated/prisma/enums';
import { UserStatus } from '../generated/prisma/client';
import { lockAccounts } from '../suspensions/account-locks';
import { organiserDemotionBlockers } from '../suspensions/open-business';
import { UserAvatarService } from '../users/user-avatar.service';
import {
  deleteLoginCredentialsTx,
  tombstoneUserRowTx,
} from '../privacy/user-tombstone';
import type { AdminUserDetailsDto } from './dto/admin-user-details.dto';

/**
 * TTW-320: serialises every deletion of an admin account, so two admins removing each other at
 * the same moment cannot both pass the "another active admin remains" check. It is the same lock
 * as role changes (TTW-317), so a deletion and a role change cannot both pass the last-holder rule.
 */
export const ADMIN_ACCOUNT_DELETE_LOCK_KEY = ADMIN_ROLE_CHANGE_LOCK_KEY;

const ADMIN_USER_LIST_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  status: true,
  createdAt: true,
  emailVerifiedAt: true,
  adminRole: { select: { id: true, name: true } },
} as const;

/** Row of the Admin team page: the usual list fields plus sign-in and two-factor state. */
export type AdminTeamRow = AdminUserListRow & {
  lastLoginAt: Date | null;
  mfaEnabled: boolean;
};

export type AdminUserListRow = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  emailVerifiedAt: Date | null;
  /** TTW-317: only meaningful for ADMIN accounts. */
  adminRole: { id: string; name: string } | null;
};

@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adminMfa: AdminMfaService,
    private readonly organizerApplications: OrganizerApplicationsService,
    private readonly permissions: AdminPermissionsService,
    private readonly userAvatars: UserAvatarService,
  ) {}

  /**
   * TTW-318: one page of ADMIN accounts (never DELETED), for the Admin team page. Only the date
   * the second factor was enabled is read from the MFA credential, never a secret.
   */
  async listAdminsPage(query: {
    q?: string;
    status?: UserStatus;
    page?: number;
    limit?: number;
  }) {
    const limit = Math.min(
      Math.max(Math.trunc(query.limit ?? 10) || 10, 1),
      50,
    );
    const page = Math.max(Math.trunc(query.page ?? 1) || 1, 1);
    const trimmed = query.q?.trim();
    const where = {
      role: UserRole.ADMIN,
      status:
        query.status === UserStatus.ACTIVE ||
        query.status === UserStatus.SUSPENDED
          ? query.status
          : { not: UserStatus.DELETED },
      ...(trimmed
        ? {
            OR: [
              { email: { contains: trimmed, mode: 'insensitive' as const } },
              {
                firstName: { contains: trimmed, mode: 'insensitive' as const },
              },
              {
                lastName: { contains: trimmed, mode: 'insensitive' as const },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          ...ADMIN_USER_LIST_SELECT,
          lastLoginAt: true,
          adminMfaCredential: { select: { enabledAt: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    const items: AdminTeamRow[] = rows.map(
      ({ adminMfaCredential, ...rest }) => ({
        ...rest,
        mfaEnabled: adminMfaCredential?.enabledAt != null,
      }),
    );
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    };
  }

  /** TTW-313: one page of customers and organisers (never ADMIN, never DELETED). */
  async listUsersPage(query: {
    q?: string;
    role?: UserRole;
    status?: UserStatus;
    page?: number;
    limit?: number;
  }) {
    const limit = Math.min(
      Math.max(Math.trunc(query.limit ?? 10) || 10, 1),
      50,
    );
    const page = Math.max(Math.trunc(query.page ?? 1) || 1, 1);
    const trimmed = query.q?.trim();
    const where = {
      status:
        query.status === UserStatus.ACTIVE ||
        query.status === UserStatus.SUSPENDED
          ? query.status
          : { not: UserStatus.DELETED },
      role:
        query.role && query.role !== UserRole.ADMIN
          ? query.role
          : { not: UserRole.ADMIN },
      ...(trimmed
        ? {
            OR: [
              { email: { contains: trimmed, mode: 'insensitive' as const } },
              {
                firstName: { contains: trimmed, mode: 'insensitive' as const },
              },
              {
                lastName: { contains: trimmed, mode: 'insensitive' as const },
              },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: ADMIN_USER_LIST_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    };
  }

  /**
   * TTW-339: one customer or organiser, for the Users page drawer. Every field is selected by
   * name, so a new column on `User` or its relations is never exposed by default.
   *
   * @throws NotFoundException (404) for an unknown, deleted or admin account
   */
  async getUserDetails(userId: string): Promise<AdminUserDetailsDto> {
    const row = await this.prisma.user.findFirst({
      where: {
        id: userId,
        role: { not: UserRole.ADMIN },
        status: { not: UserStatus.DELETED },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        emailVerifiedAt: true,
        phone: true,
        role: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        _count: {
          select: {
            orders: true,
            campaigns: true,
            designs: true,
            payouts: true,
          },
        },
        organizerApplications: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: {
            status: true,
            organisationName: true,
            intendedUse: true,
            createdAt: true,
            reviewedAt: true,
            customerVisibleReason: true,
          },
        },
        addresses: {
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
          select: {
            id: true,
            recipientName: true,
            phone: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            state: true,
            postalCode: true,
            country: true,
            landmark: true,
            isDefault: true,
          },
        },
      },
    });
    if (!row) throw new NotFoundException('User not found');

    const { _count, organizerApplications, ...account } = row;
    return {
      ...account,
      counts: _count,
      organizerApplication: organizerApplications[0] ?? null,
    };
  }

  async searchUsers(
    q?: string,
    take = 50,
    role?: UserRole,
    excludeRole?: UserRole,
  ): Promise<AdminUserListRow[]> {
    const trimmed = q?.trim();
    const limit = Math.min(Math.max(take, 1), 100);

    return this.prisma.user.findMany({
      where: {
        status: { not: UserStatus.DELETED },
        ...(role
          ? { role }
          : excludeRole
            ? { role: { not: excludeRole } }
            : {}),
        ...(trimmed
          ? {
              OR: [
                { email: { contains: trimmed, mode: 'insensitive' } },
                { firstName: { contains: trimmed, mode: 'insensitive' } },
                { lastName: { contains: trimmed, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: ADMIN_USER_LIST_SELECT,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async setUserRole(
    actorUserId: string,
    actorRole: UserRole,
    targetUserId: string,
    newRole: UserRole,
    reason?: string,
  ): Promise<AdminUserListRow> {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, status: { not: UserStatus.DELETED } },
      select: ADMIN_USER_LIST_SELECT,
    });

    if (!target) {
      throw new NotFoundException('User not found');
    }

    // TTW-316: an account never becomes an admin by promotion; admins are invited (TTW-315).
    if (newRole === UserRole.ADMIN) {
      throw new BadRequestException(
        'Admin access cannot be granted to an existing account. Invite the person from the Admin team page instead.',
      );
    }

    if (target.role === newRole) {
      return target;
    }

    // TTW-320: an admin is never downgraded to a leftover customer account; the account is deleted.
    if (target.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'An admin account cannot be turned into another role. Delete the admin account from the Admin team page instead.',
      );
    }

    // TTW-111: taking the organiser role away is as deliberate as granting it.
    if (
      target.role === UserRole.ORGANIZER &&
      newRole === UserRole.CUSTOMER &&
      (reason?.trim().length ?? 0) < 10
    ) {
      throw new BadRequestException(
        'ORGANIZER→CUSTOMER requires a reason (10–500 characters)',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (target.role === UserRole.CUSTOMER && newRole === UserRole.ORGANIZER) {
        await this.organizerApplications.ensureApprovedApplicationForOverride(
          tx,
          {
            actorUserId,
            targetUserId,
            reason: reason ?? '',
          },
        );
      }

      // TTW-111: an organiser goes back to customer only once nothing is left open, and has to
      // apply again afterwards.
      if (target.role === UserRole.ORGANIZER && newRole === UserRole.CUSTOMER) {
        await lockAccounts(tx, [targetUserId]);
        const blockers = await organiserDemotionBlockers(tx, targetUserId);
        if (blockers.length > 0) {
          throw new ConflictException({
            message: `This organiser still has open business. ${blockers.join('. ')}.`,
            code: 'ORGANIZER_HAS_OPEN_BUSINESS',
            blockers,
          });
        }
        await tx.organizerApplication.updateMany({
          where: {
            userId: targetUserId,
            status: {
              in: [
                OrganizerApplicationStatus.APPROVED,
                OrganizerApplicationStatus.PENDING,
              ],
            },
          },
          data: { status: OrganizerApplicationStatus.WITHDRAWN },
        });
      }

      const row = await tx.user.update({
        where: { id: targetUserId },
        data: { role: newRole },
        select: ADMIN_USER_LIST_SELECT,
      });
      await tx.authToken.deleteMany({
        where: {
          userId: targetUserId,
          tokenType: TokenType.REFRESH,
        },
      });
      await tx.authSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return row;
    });

    await this.audit.log({
      eventName: 'admin.user.role_updated',
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: targetUserId,
      actorUserId,
      actorRole,
      targetType: 'User',
      targetId: targetUserId,
      before: { role: target.role },
      after: { role: newRole },
      metadata: { reason: reason?.trim() || null },
      note:
        target.role === UserRole.CUSTOMER && newRole === UserRole.ORGANIZER
          ? 'Admin CUSTOMER→ORGANIZER override'
          : 'Admin changed user role',
      source: AuditSource.ADMIN_API,
    });

    return updated;
  }

  /**
   * TTW-320: removes an admin by deleting their account (soft deletion: the row stays as a
   * tombstone so audit entries and `invitedBy` links keep pointing at something). The real email
   * address is freed, so the person can be invited again; every session is revoked and every
   * credential removed, so they cannot sign in on either surface.
   *
   * Guards, all checked under one advisory lock so two simultaneous removals cannot empty the team:
   * not yourself, only ADMIN accounts, only with `admins.manage` and never an admin more powerful
   * than the actor, never the last active admin or last holder of `roles.manage`, and nothing that carries
   * customer data (orders, campaigns, payouts, designs: admins promoted before TTW-316 may have some).
   *
   * @throws NotFoundException (404) when the account does not exist or is already deleted
   * @throws BadRequestException (400) for yourself, a non-admin account, or the last active admin
   * @throws ForbiddenException (403) when the actor may not remove this admin
   * @throws ConflictException (409) when the account owns customer data, or nobody else could manage roles
   */
  async deleteAdmin(
    actorUserId: string,
    actorRole: UserRole,
    targetUserId: string,
    reason?: string,
  ): Promise<{ deleted: true }> {
    const erasedAvatarKey = await this.prisma.$transaction(async (tx) => {
      await lockAdminRoleChanges(tx);

      const target = await tx.user.findFirst({
        where: { id: targetUserId, status: { not: UserStatus.DELETED } },
        select: {
          id: true,
          role: true,
          status: true,
          adminRole: {
            select: { permissions: { select: { permission: true } } },
          },
        },
      });
      if (!target) throw new NotFoundException('User not found');
      if (target.id === actorUserId) {
        throw new BadRequestException(
          'You cannot delete your own account here. Ask another admin to do it.',
        );
      }
      if (target.role !== UserRole.ADMIN) {
        throw new BadRequestException(
          'Only admin accounts can be deleted from the Admin team page.',
        );
      }
      // TTW-317: removing an admin is `admins.manage`, and never of someone more powerful.
      // Read under the lock: the actor may have been demoted or removed while waiting for it.
      const held = await this.permissions.forUser(actorUserId, tx);
      const targetCodes =
        target.adminRole?.permissions.map((p) => p.permission) ?? [];
      if (
        !held.has('admins.manage') ||
        missingPermissions(held, targetCodes).length > 0
      ) {
        throw new ForbiddenException(
          'You cannot remove an admin whose role has permissions you do not hold',
        );
      }
      if (target.status === UserStatus.ACTIVE) {
        const otherActiveAdmins = await tx.user.count({
          where: {
            role: UserRole.ADMIN,
            status: UserStatus.ACTIVE,
            id: { not: targetUserId },
          },
        });
        if (otherActiveAdmins === 0) {
          throw new BadRequestException(
            'Cannot delete this account: this is the last admin who can sign in. Invite another admin first.',
          );
        }
      }

      if (targetCodes.includes(ROLE_MANAGEMENT_PERMISSION)) {
        await assertAnotherRoleManagerRemains(tx, {
          exceptUserId: targetUserId,
        });
      }

      const [orders, campaigns, payouts, designs] = await Promise.all([
        tx.order.count({ where: { userId: targetUserId } }),
        tx.campaign.count({ where: { organizerId: targetUserId } }),
        tx.payout.count({ where: { recipientUserId: targetUserId } }),
        tx.design.count({ where: { userId: targetUserId } }),
      ]);
      if (orders + campaigns + payouts + designs > 0) {
        throw new ConflictException({
          message:
            'This admin account also holds customer data (orders, campaigns, payouts or designs), so it is not deleted automatically.',
          orders,
          campaigns,
          payouts,
          designs,
        });
      }

      // Same order as the privacy erasure: disable sign-in first, then close every way back in.
      const avatarKey = await tombstoneUserRowTx(tx, targetUserId);
      await tx.authSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await deleteLoginCredentialsTx(tx, targetUserId);

      await this.audit.log(
        {
          eventName: 'admin.user.deleted',
          action: AuditAction.DELETE,
          entityType: 'User',
          entityId: targetUserId,
          actorUserId,
          actorRole,
          targetType: 'User',
          targetId: targetUserId,
          before: { role: UserRole.ADMIN, status: target.status },
          after: { status: UserStatus.DELETED },
          // Never the email address: the audit trail keeps the id and the reason only.
          metadata: { reason: reason ?? null },
          note: 'Admin account deleted',
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
      return avatarKey;
    });

    // The object store is outside the transaction: a failure here must not undo the deletion.
    if (erasedAvatarKey) {
      try {
        await this.userAvatars.purgeObject(erasedAvatarKey);
      } catch (error) {
        this.logger.warn(
          `Could not delete the profile picture of deleted admin ${targetUserId}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
    return { deleted: true };
  }

  /** Clear MFA for an ADMIN user and revoke their sessions (audited). */
  async resetUserMfa(
    actorUserId: string,
    actorRole: UserRole,
    targetUserId: string,
  ): Promise<{ reset: true }> {
    // TTW-317: nobody weakens the sign-in of an admin more powerful than themself.
    const target = await this.prisma.user.findFirst({
      where: {
        id: targetUserId,
        role: UserRole.ADMIN,
        status: { not: UserStatus.DELETED },
      },
      select: {
        adminRole: {
          select: { permissions: { select: { permission: true } } },
        },
      },
    });
    if (target) {
      const held = await this.permissions.forUser(actorUserId);
      const missing = missingPermissions(
        held,
        target.adminRole?.permissions.map((p) => p.permission) ?? [],
      );
      if (missing.length > 0) {
        throw new ForbiddenException(
          'You cannot reset the two-factor authentication of an admin whose role has permissions you do not hold',
        );
      }
    }
    return this.adminMfa.resetMfaForUser(actorUserId, actorRole, targetUserId);
  }
}
