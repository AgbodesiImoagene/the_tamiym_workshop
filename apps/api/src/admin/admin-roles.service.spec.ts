import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { UserRole } from '../generated/prisma/enums';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import {
  AdminRolesService,
  assertAnotherRoleManagerRemains,
} from './admin-roles.service';

const actor = { id: 'a1', role: UserRole.ADMIN } as RequestUser;

function roleRow(over: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    name: 'Custom',
    description: '',
    isSystem: false,
    permissions: [{ permission: 'admins.invite' }],
    _count: { users: 0, invitations: 0 },
    ...over,
  };
}

describe('AdminRolesService (TTW-317)', () => {
  let service: AdminRolesService;
  let prisma: Record<string, any>;
  let audit: { log: jest.Mock };
  let permissions: { forUser: jest.Mock };

  beforeEach(() => {
    prisma = {
      adminRole: {
        findMany: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      adminRolePermission: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    prisma.$transaction = jest.fn((fn: (tx: unknown) => unknown) => fn(prisma));
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    permissions = {
      forUser: jest
        .fn()
        .mockResolvedValue(new Set(['admins.invite', 'roles.manage'])),
    };
    service = new AdminRolesService(
      prisma as never,
      audit as never,
      permissions as never,
    );
  });

  it('lists the permission catalogue and the caller permissions', async () => {
    expect(service.catalogue().map((p) => p.code)).toContain('roles.manage');
    await expect(service.myPermissions(actor)).resolves.toEqual({
      permissions: ['admins.invite', 'roles.manage'],
    });
  });

  it('lists roles with sorted permissions and the admin count', async () => {
    prisma.adminRole.findMany.mockResolvedValue([
      roleRow({
        permissions: [{ permission: 'b.x' }, { permission: 'a.x' }],
        _count: { users: 3, invitations: 0 },
      }),
    ]);
    await expect(service.list()).resolves.toEqual([
      expect.objectContaining({ permissions: ['a.x', 'b.x'], adminCount: 3 }),
    ]);
  });

  describe('create', () => {
    it('rejects unknown and empty permission sets', async () => {
      await expect(
        service.create(actor, { name: 'X', permissions: ['payouts.approve'] }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.create(actor, { name: 'X', permissions: [] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses permissions the creator does not hold', async () => {
      await expect(
        service.create(actor, { name: 'X', permissions: ['admins.manage'] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.adminRole.create).not.toHaveBeenCalled();
    });

    it('creates a non-system role, audits it, and maps a duplicate name to 409', async () => {
      prisma.adminRole.create.mockResolvedValue({ id: 'r1', name: 'X' });
      prisma.adminRole.findUnique.mockResolvedValue(roleRow({ name: 'X' }));
      await service.create(actor, {
        name: ' X ',
        permissions: ['admins.invite', 'admins.invite'],
      });
      expect(prisma.adminRole.create.mock.calls[0][0].data).toMatchObject({
        name: 'X',
        isSystem: false,
      });
      expect(audit.log.mock.calls[0][0].eventName).toBe('admin.role.created');

      prisma.adminRole.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 't',
        }),
      );
      await expect(
        service.create(actor, { name: 'X', permissions: ['admins.invite'] }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  it('treats role names as unique whatever their case', async () => {
    prisma.adminRole.findFirst.mockResolvedValue({ id: 'other' });
    prisma.adminRole.findUnique.mockResolvedValue(roleRow());
    await expect(
      service.create(actor, {
        name: 'super ADMIN',
        permissions: ['admins.invite'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.update(actor, 'r1', { name: 'super ADMIN' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.adminRole.create).not.toHaveBeenCalled();
    expect(prisma.adminRole.update).not.toHaveBeenCalled();
  });

  describe('update', () => {
    it('404s on an unknown role and refuses system roles', async () => {
      prisma.adminRole.findUnique.mockResolvedValueOnce(null);
      await expect(service.update(actor, 'x', {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({ isSystem: true }),
      );
      await expect(service.update(actor, 'r1', {})).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('lets an actor edit a role whose permissions they all hold, adding ones they hold', async () => {
      prisma.adminRole.findUnique
        .mockResolvedValueOnce(
          roleRow({ permissions: [{ permission: 'admins.invite' }] }),
        )
        .mockResolvedValue(
          roleRow({
            permissions: [
              { permission: 'admins.invite' },
              { permission: 'roles.manage' },
            ],
          }),
        );
      await expect(
        service.update(actor, 'r1', {
          permissions: ['admins.invite', 'roles.manage'],
        }),
      ).resolves.toBeDefined();
      expect(prisma.adminRolePermission.createMany).toHaveBeenCalled();
    });

    it('refuses to edit a role carrying permissions the actor does not hold, even a rename', async () => {
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({
          permissions: [
            { permission: 'roles.manage' },
            { permission: 'admins.manage' },
          ],
        }),
      );
      await expect(
        service.update(actor, 'r1', { name: 'Renamed' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.adminRole.update).not.toHaveBeenCalled();
    });

    it('refuses to strip permissions the actor does not hold from a role', async () => {
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({
          permissions: [
            { permission: 'roles.manage' },
            { permission: 'admins.manage' },
          ],
        }),
      );
      await expect(
        service.update(actor, 'r1', { permissions: ['roles.manage'] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.adminRolePermission.deleteMany).not.toHaveBeenCalled();
    });

    it('refuses to add a permission the actor lacks', async () => {
      prisma.adminRole.findUnique.mockResolvedValueOnce(roleRow());
      await expect(
        service.update(actor, 'r1', {
          permissions: ['admins.invite', 'admins.manage'],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.adminRole.update).not.toHaveBeenCalled();
    });

    it('refuses to drop roles.manage when nobody else holds it', async () => {
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({ permissions: [{ permission: 'roles.manage' }] }),
      );
      prisma.user.count.mockResolvedValue(0);
      await expect(
        service.update(actor, 'r1', { permissions: ['admins.invite'] }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.adminRolePermission.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('refuses to delete a role carrying permissions the actor does not hold', async () => {
      prisma.adminRole.findUnique.mockResolvedValue(
        roleRow({ permissions: [{ permission: 'admins.manage' }] }),
      );
      await expect(service.remove(actor, 'r1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.adminRole.delete).not.toHaveBeenCalled();
    });

    it('refuses system roles, roles in use, and deletes an unused custom role with an audit', async () => {
      prisma.adminRole.findUnique.mockResolvedValueOnce(null);
      await expect(service.remove(actor, 'x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({ isSystem: true }),
      );
      await expect(service.remove(actor, 'r1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({ _count: { users: 1, invitations: 0 } }),
      );
      await expect(service.remove(actor, 'r1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      prisma.adminRole.findUnique.mockResolvedValueOnce(
        roleRow({ _count: { users: 0, invitations: 1 } }),
      );
      await expect(service.remove(actor, 'r1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.adminRole.delete).not.toHaveBeenCalled();

      prisma.adminRole.findUnique.mockResolvedValueOnce(roleRow());
      await service.remove(actor, 'r1');
      expect(prisma.adminRole.delete).toHaveBeenCalledWith({
        where: { id: 'r1' },
      });
      expect(audit.log.mock.calls.at(-1)?.[0].eventName).toBe(
        'admin.role.deleted',
      );
    });
  });

  describe('assignRole', () => {
    const target = (codes: string[]) => ({
      id: 't1',
      adminRole: {
        id: 'cur',
        name: 'Current',
        permissions: codes.map((permission) => ({ permission })),
      },
    });
    const next = (codes: string[]) => ({
      id: 'nxt',
      name: 'Next',
      permissions: codes.map((permission) => ({ permission })),
    });

    it('404s on a non-admin target and 400s on an unknown role', async () => {
      prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.assignRole(actor, 't1', 'nxt'),
      ).rejects.toBeInstanceOf(NotFoundException);
      prisma.user.findFirst.mockResolvedValueOnce(target(['admins.invite']));
      prisma.adminRole.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.assignRole(actor, 't1', 'nxt'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a new role or a current role with permissions the actor lacks', async () => {
      prisma.user.findFirst.mockResolvedValue(target(['admins.invite']));
      prisma.adminRole.findUnique.mockResolvedValue(next(['admins.manage']));
      await expect(
        service.assignRole(actor, 't1', 'nxt'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.user.findFirst.mockResolvedValue(target(['admins.manage']));
      prisma.adminRole.findUnique.mockResolvedValue(next(['admins.invite']));
      await expect(
        service.assignRole(actor, 't1', 'nxt'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses to remove the last roles.manage holder', async () => {
      prisma.user.findFirst.mockResolvedValue(target(['roles.manage']));
      prisma.adminRole.findUnique.mockResolvedValue(next(['admins.invite']));
      prisma.user.count.mockResolvedValue(0);
      await expect(
        service.assignRole(actor, 't1', 'nxt'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('assigns, audits before and after, and is a no-op for the same role', async () => {
      prisma.user.findFirst.mockResolvedValue(target(['admins.invite']));
      prisma.adminRole.findUnique.mockResolvedValue(next(['admins.invite']));
      await expect(service.assignRole(actor, 't1', 'nxt')).resolves.toEqual({
        id: 't1',
        adminRole: { id: 'nxt', name: 'Next' },
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { adminRoleId: 'nxt' },
      });
      expect(audit.log.mock.calls[0][0]).toMatchObject({
        eventName: 'admin.user.admin_role_assigned',
        before: { adminRole: 'Current' },
        after: { adminRole: 'Next' },
      });

      prisma.user.update.mockClear();
      audit.log.mockClear();
      prisma.user.findFirst.mockResolvedValue({
        id: 't1',
        adminRole: {
          id: 'nxt',
          name: 'Next',
          permissions: [{ permission: 'admins.invite' }],
        },
      });
      await service.assignRole(actor, 't1', 'nxt');
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });
  });

  it('assertAnotherRoleManagerRemains passes when another holder exists', async () => {
    prisma.user.count.mockResolvedValue(2);
    await expect(
      assertAnotherRoleManagerRemains(prisma as never, { exceptUserId: 'x' }),
    ).resolves.toBeUndefined();
    expect(prisma.user.count.mock.calls[0][0].where).toMatchObject({
      role: UserRole.ADMIN,
      id: { not: 'x' },
    });
  });
});
