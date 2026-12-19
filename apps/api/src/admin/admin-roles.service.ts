import { paginate } from '../common/pagination';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import {
  AuditAction,
  AuditSource,
  UserRole,
  UserStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  ADMIN_PERMISSIONS,
  ROLE_MANAGEMENT_PERMISSION,
  isAdminPermission,
  missingPermissions,
} from '../auth/admin-permissions';
import { AdminPermissionsService } from '../auth/admin-permissions.service';
import type { RequestUser } from '../auth/strategies/jwt.strategy';

/** Serialises every change that can remove a holder of `roles.manage` (the last-holder rule). */
export const ADMIN_ROLE_CHANGE_LOCK_KEY = 3170001;

export interface AdminRoleView {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  adminCount: number;
}

type Tx = Prisma.TransactionClient;

/**
 * TTW-317: last-holder rule. Within a transaction that already holds the advisory lock, throws
 * unless at least one ACTIVE admin other than `exceptUserId`, whose role is not `exceptRoleId`,
 * still holds `roles.manage`. Call it only when the change would remove a holder.
 */
export async function assertAnotherRoleManagerRemains(
  tx: Tx,
  opts: { exceptUserId?: string; exceptRoleId?: string },
): Promise<void> {
  const others = await tx.user.count({
    where: {
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      ...(opts.exceptUserId ? { id: { not: opts.exceptUserId } } : {}),
      adminRole: {
        ...(opts.exceptRoleId ? { id: { not: opts.exceptRoleId } } : {}),
        permissions: { some: { permission: ROLE_MANAGEMENT_PERMISSION } },
      },
    },
  });
  if (others === 0) {
    throw new ConflictException(
      'This would leave nobody able to manage roles. Give another active admin a role with "roles.manage" first.',
    );
  }
}

export async function lockAdminRoleChanges(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_ROLE_CHANGE_LOCK_KEY})`;
}

function validatePermissionCodes(codes: string[]): string[] {
  const unique = [...new Set(codes)];
  const unknown = unique.filter((c) => !isAdminPermission(c));
  if (unknown.length > 0) {
    throw new BadRequestException(`Unknown permission: ${unknown.join(', ')}`);
  }
  if (unique.length === 0) {
    throw new BadRequestException('A role needs at least one permission');
  }
  return unique.sort();
}

@Injectable()
export class AdminRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly permissions: AdminPermissionsService,
  ) {}

  catalogue() {
    return Object.entries(ADMIN_PERMISSIONS).map(([code, description]) => ({
      code,
      description,
    }));
  }

  async myPermissions(actor: RequestUser): Promise<{ permissions: string[] }> {
    const held = await this.permissions.forUser(actor.id);
    return { permissions: [...held].sort() };
  }

  /** One page of roles with their permissions, system roles first, searched by name. */
  async listPage(query: { page?: number; limit?: number; q?: string }) {
    const text = query.q?.trim();
    const where: Prisma.AdminRoleWhereInput = text
      ? { name: { contains: text, mode: 'insensitive' } }
      : {};
    const page = await paginate(query, {
      count: () => this.prisma.adminRole.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.adminRole.findMany({
          where,
          orderBy: [{ isSystem: 'desc' }, { name: 'asc' }, { id: 'asc' }],
          skip,
          take,
          include: {
            permissions: { select: { permission: true } },
            _count: { select: { users: true } },
          },
        }),
    });
    return { ...page, items: page.items.map((r) => this.toView(r)) };
  }

  /** Every role with its permissions: the team screens need all of them to judge who may do what. */
  async list(): Promise<AdminRoleView[]> {
    const roles = await this.prisma.adminRole.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: {
        permissions: { select: { permission: true } },
        _count: { select: { users: true } },
      },
    });
    return roles.map((r) => this.toView(r));
  }

  private toView(r: {
    id: string;
    name: string;
    description: string;
    isSystem: boolean;
    permissions: { permission: string }[];
    _count: { users: number };
  }): AdminRoleView {
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      permissions: r.permissions.map((p) => p.permission).sort(),
      adminCount: r._count.users,
    };
  }

  private async viewOf(id: string, db: Tx | PrismaService = this.prisma) {
    const row = await db.adminRole.findUnique({
      where: { id },
      include: {
        permissions: { select: { permission: true } },
        _count: { select: { users: true } },
      },
    });
    if (!row) throw new NotFoundException('Role not found');
    return this.toView(row);
  }

  /** Names differing only by case ("super admin" / "Super admin") would be confused. */
  private async assertNameFree(tx: Tx, name: string, exceptId?: string) {
    const clash = await tx.adminRole.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw this.nameTaken();
  }

  private async assertHolds(
    actor: RequestUser,
    codes: string[],
    db?: Tx,
  ): Promise<Set<string>> {
    const held = await this.permissions.forUser(actor.id, db);
    const missing = missingPermissions(held, codes);
    if (missing.length > 0) {
      throw new ForbiddenException(
        `You cannot grant permissions you do not hold: ${missing.join(', ')}`,
      );
    }
    return held;
  }

  async create(
    actor: RequestUser,
    input: { name: string; description?: string; permissions: string[] },
  ): Promise<AdminRoleView> {
    const codes = validatePermissionCodes(input.permissions);
    await this.assertHolds(actor, codes);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockAdminRoleChanges(tx);
        await this.assertNameFree(tx, input.name.trim());
        const created = await tx.adminRole.create({
          data: {
            name: input.name.trim(),
            description: input.description?.trim() ?? '',
            isSystem: false,
            permissions: {
              create: codes.map((permission) => ({ permission })),
            },
          },
        });
        await this.audit.log(
          {
            eventName: 'admin.role.created',
            action: AuditAction.CREATE,
            entityType: 'AdminRole',
            entityId: created.id,
            actorUserId: actor.id,
            actorRole: actor.role,
            after: { name: created.name, permissions: codes },
            source: AuditSource.ADMIN_API,
          },
          tx,
        );
        return this.viewOf(created.id, tx);
      });
    } catch (error) {
      if (this.isUnique(error)) throw this.nameTaken();
      throw error;
    }
  }

  async update(
    actor: RequestUser,
    id: string,
    input: { name?: string; description?: string; permissions?: string[] },
  ): Promise<AdminRoleView> {
    const codes = input.permissions
      ? validatePermissionCodes(input.permissions)
      : undefined;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockAdminRoleChanges(tx);
        const role = await tx.adminRole.findUnique({
          where: { id },
          include: { permissions: { select: { permission: true } } },
        });
        if (!role) throw new NotFoundException('Role not found');
        if (role.isSystem) {
          throw new ForbiddenException('System roles cannot be edited');
        }
        const before = role.permissions.map((p) => p.permission).sort();
        // Nobody edits (renames, adds to or strips) a role more powerful than themself: they
        // must hold every permission it carries now, as for assigning it to an admin.
        await this.assertHolds(actor, before, tx);
        if (codes) {
          // Anti-escalation: and every permission being ADDED.
          const added = codes.filter((c) => !before.includes(c));
          await this.assertHolds(actor, added, tx);
          if (
            before.includes(ROLE_MANAGEMENT_PERMISSION) &&
            !codes.includes(ROLE_MANAGEMENT_PERMISSION)
          ) {
            await assertAnotherRoleManagerRemains(tx, { exceptRoleId: id });
          }
        }
        if (input.name !== undefined) {
          await this.assertNameFree(tx, input.name.trim(), id);
        }
        await tx.adminRole.update({
          where: { id },
          data: {
            ...(input.name !== undefined ? { name: input.name.trim() } : {}),
            ...(input.description !== undefined
              ? { description: input.description.trim() }
              : {}),
          },
        });
        if (codes) {
          await tx.adminRolePermission.deleteMany({ where: { roleId: id } });
          await tx.adminRolePermission.createMany({
            data: codes.map((permission) => ({ roleId: id, permission })),
          });
        }
        const after = await this.viewOf(id, tx);
        await this.audit.log(
          {
            eventName: 'admin.role.updated',
            action: AuditAction.UPDATE,
            entityType: 'AdminRole',
            entityId: id,
            actorUserId: actor.id,
            actorRole: actor.role,
            before: {
              name: role.name,
              description: role.description,
              permissions: before,
            },
            after: {
              name: after.name,
              description: after.description,
              permissions: after.permissions,
            },
            source: AuditSource.ADMIN_API,
          },
          tx,
        );
        return after;
      });
    } catch (error) {
      if (this.isUnique(error)) throw this.nameTaken();
      throw error;
    }
  }

  async remove(actor: RequestUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockAdminRoleChanges(tx);
      const role = await tx.adminRole.findUnique({
        where: { id },
        include: {
          permissions: { select: { permission: true } },
          _count: { select: { users: true, invitations: true } },
        },
      });
      if (!role) throw new NotFoundException('Role not found');
      if (role.isSystem) {
        throw new ForbiddenException('System roles cannot be deleted');
      }
      await this.assertHolds(
        actor,
        role.permissions.map((p) => p.permission),
        tx,
      );
      if (role._count.users > 0 || role._count.invitations > 0) {
        throw new ConflictException(
          'This role is still assigned to an admin or an invitation. Move them to another role first.',
        );
      }
      await tx.adminRole.delete({ where: { id } });
      await this.audit.log(
        {
          eventName: 'admin.role.deleted',
          action: AuditAction.DELETE,
          entityType: 'AdminRole',
          entityId: id,
          actorUserId: actor.id,
          actorRole: actor.role,
          before: {
            name: role.name,
            permissions: role.permissions.map((p) => p.permission).sort(),
          },
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
    });
  }

  /**
   * Give an admin another role. The actor must hold every permission of the new role AND of the
   * target's current role (nobody edits an admin more powerful than themself), and the change may
   * not remove the last holder of `roles.manage`.
   */
  async assignRole(
    actor: RequestUser,
    targetUserId: string,
    roleId: string,
  ): Promise<{ id: string; adminRole: { id: string; name: string } }> {
    return this.prisma.$transaction(async (tx) => {
      await lockAdminRoleChanges(tx);
      const target = await tx.user.findFirst({
        where: {
          id: targetUserId,
          role: UserRole.ADMIN,
          status: { not: UserStatus.DELETED },
        },
        select: {
          id: true,
          adminRole: {
            select: {
              id: true,
              name: true,
              permissions: { select: { permission: true } },
            },
          },
        },
      });
      if (!target) throw new NotFoundException('Admin not found');
      const next = await tx.adminRole.findUnique({
        where: { id: roleId },
        select: {
          id: true,
          name: true,
          permissions: { select: { permission: true } },
        },
      });
      if (!next) throw new BadRequestException('Unknown admin role');

      const held = await this.permissions.forUser(actor.id, tx);
      const nextCodes = next.permissions.map((p) => p.permission);
      const currentCodes =
        target.adminRole?.permissions.map((p) => p.permission) ?? [];
      const missing = missingPermissions(held, [...nextCodes, ...currentCodes]);
      if (missing.length > 0) {
        throw new ForbiddenException(
          'You cannot change the role of this admin, or give this role: it carries permissions you do not hold',
        );
      }
      if (
        currentCodes.includes(ROLE_MANAGEMENT_PERMISSION) &&
        !nextCodes.includes(ROLE_MANAGEMENT_PERMISSION)
      ) {
        await assertAnotherRoleManagerRemains(tx, {
          exceptUserId: targetUserId,
        });
      }
      if (target.adminRole?.id !== next.id) {
        await tx.user.update({
          where: { id: targetUserId },
          data: { adminRoleId: next.id },
        });
        await this.audit.log(
          {
            eventName: 'admin.user.admin_role_assigned',
            action: AuditAction.UPDATE,
            entityType: 'User',
            entityId: targetUserId,
            actorUserId: actor.id,
            actorRole: actor.role,
            targetType: 'User',
            targetId: targetUserId,
            before: { adminRole: target.adminRole?.name ?? null },
            after: { adminRole: next.name },
            source: AuditSource.ADMIN_API,
          },
          tx,
        );
      }
      return { id: targetUserId, adminRole: { id: next.id, name: next.name } };
    });
  }

  private isUnique(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  private nameTaken(): ConflictException {
    return new ConflictException('A role with this name already exists');
  }
}
