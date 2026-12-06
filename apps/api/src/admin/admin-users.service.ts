import {
  BadRequestException,
  ForbiddenException,
  Injectable,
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
  assertAnotherRoleManagerRemains,
  lockAdminRoleChanges,
} from './admin-roles.service';
import { OrganizerApplicationsService } from '../organizer/organizer-applications.service';
import {
  AuditAction,
  AuditSource,
  TokenType,
  UserRole,
} from '../generated/prisma/enums';
import { UserStatus } from '../generated/prisma/client';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adminMfa: AdminMfaService,
    private readonly organizerApplications: OrganizerApplicationsService,
    private readonly permissions: AdminPermissionsService,
  ) {}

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

    if (target.role === UserRole.ADMIN) {
      const adminCount = await this.prisma.user.count({
        where: {
          role: UserRole.ADMIN,
          status: { not: UserStatus.DELETED },
        },
      });
      if (adminCount <= 1) {
        throw new BadRequestException(
          'Cannot change role: this is the only admin account. Invite another admin first.',
        );
      }
    }

    // TTW-317: removing admin access is admin management, not user management.
    const actorHeld =
      target.role === UserRole.ADMIN
        ? await this.permissions.forUser(actorUserId)
        : null;
    if (actorHeld && !actorHeld.has('admins.manage')) {
      throw new ForbiddenException('You may not change the role of an admin');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (target.role === UserRole.ADMIN && actorHeld) {
        await lockAdminRoleChanges(tx);
        const targetRole = await tx.user.findUnique({
          where: { id: targetUserId },
          select: {
            adminRole: {
              select: { permissions: { select: { permission: true } } },
            },
          },
        });
        const codes =
          targetRole?.adminRole?.permissions.map((p) => p.permission) ?? [];
        if (missingPermissions(actorHeld, codes).length > 0) {
          throw new ForbiddenException(
            'You cannot demote an admin whose role has permissions you do not hold',
          );
        }
        if (codes.includes(ROLE_MANAGEMENT_PERMISSION)) {
          await assertAnotherRoleManagerRemains(tx, {
            exceptUserId: targetUserId,
          });
        }
      }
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

      const row = await tx.user.update({
        where: { id: targetUserId },
        data: {
          role: newRole,
          ...(target.role === UserRole.ADMIN ? { adminRoleId: null } : {}),
        },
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
      note:
        target.role === UserRole.CUSTOMER && newRole === UserRole.ORGANIZER
          ? 'Admin CUSTOMER→ORGANIZER override'
          : 'Admin changed user role',
      source: AuditSource.ADMIN_API,
    });

    return updated;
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
