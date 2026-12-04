import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminMfaService } from '../auth/admin-mfa.service';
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
};

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly adminMfa: AdminMfaService,
    private readonly organizerApplications: OrganizerApplicationsService,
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

    if (target.role === newRole) {
      return target;
    }

    // TTW-314: granting ADMIN is deliberate and must be able to sign in afterwards.
    const grantingAdmin = newRole === UserRole.ADMIN;
    const adminReason = reason?.trim() ?? '';
    if (grantingAdmin) {
      if (target.status !== UserStatus.ACTIVE) {
        throw new BadRequestException(
          'Only an active account can be made an admin.',
        );
      }
      if (!target.emailVerifiedAt) {
        throw new BadRequestException(
          'This account has not verified its email, so it could never sign in as an admin.',
        );
      }
      if (adminReason.length < 10 || adminReason.length > 500) {
        throw new BadRequestException(
          'A reason of 10 to 500 characters is required to grant admin access.',
        );
      }
    }

    if (target.role === UserRole.ADMIN && newRole !== UserRole.ADMIN) {
      const adminCount = await this.prisma.user.count({
        where: {
          role: UserRole.ADMIN,
          status: { not: UserStatus.DELETED },
        },
      });
      if (adminCount <= 1) {
        throw new BadRequestException(
          'Cannot change role: this is the only admin account. Promote another admin first.',
        );
      }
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
      note: grantingAdmin
        ? `Admin granted ADMIN access: ${adminReason}`
        : target.role === UserRole.CUSTOMER && newRole === UserRole.ORGANIZER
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
    return this.adminMfa.resetMfaForUser(actorUserId, actorRole, targetUserId);
  }
}
