import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ADMIN_ACCOUNT_DELETE_LOCK_KEY,
  AdminUsersService,
} from './admin-users.service';
import { ADMIN_ROLE_CHANGE_LOCK_KEY } from './admin-roles.service';
import { TokenType, UserRole } from '../generated/prisma/enums';
import { UserStatus } from '../generated/prisma/client';

describe('AdminUsersService', () => {
  let service: AdminUsersService;
  let prisma: {
    user: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      count: jest.Mock;
      update: jest.Mock;
    };
    authToken: { deleteMany: jest.Mock };
    authSession: { updateMany: jest.Mock };
    adminMfaRecoveryCode: { deleteMany: jest.Mock };
    adminMfaCredential: { deleteMany: jest.Mock };
    userOAuthAccount: { deleteMany: jest.Mock };
    order: { count: jest.Mock };
    campaign: { count: jest.Mock };
    payout: { count: jest.Mock };
    design: { count: jest.Mock };
    $executeRaw: jest.Mock;
    $queryRaw: jest.Mock;
    campaignBalanceLedgerEntry: { groupBy: jest.Mock };
    organizerApplication: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let avatars: { purgeObject: jest.Mock };
  let audit: { log: jest.Mock };
  let permissions: { forUser: jest.Mock };
  let organizerApplications: {
    ensureApprovedApplicationForOverride: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      user: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ avatarKey: null }),
        count: jest.fn(),
        update: jest.fn(),
      },
      authToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      authSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      adminMfaRecoveryCode: { deleteMany: jest.fn().mockResolvedValue({}) },
      adminMfaCredential: { deleteMany: jest.fn().mockResolvedValue({}) },
      userOAuthAccount: { deleteMany: jest.fn().mockResolvedValue({}) },
      order: { count: jest.fn().mockResolvedValue(0) },
      campaign: { count: jest.fn().mockResolvedValue(0) },
      payout: { count: jest.fn().mockResolvedValue(0) },
      design: { count: jest.fn().mockResolvedValue(0) },
      $executeRaw: jest.fn().mockResolvedValue(undefined),
      // TTW-111: an organiser going back to customer is locked and has nothing open.
      $queryRaw: jest.fn((_sql: unknown, ids: { values: string[] }) =>
        Promise.resolve(ids.values.map((id) => ({ id, status: 'ACTIVE' }))),
      ),
      campaignBalanceLedgerEntry: { groupBy: jest.fn().mockResolvedValue([]) },
      organizerApplication: { updateMany: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((fn: (tx: typeof prisma) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    permissions = {
      forUser: jest
        .fn()
        .mockResolvedValue(new Set(['admins.manage', 'roles.manage'])),
    };
    avatars = { purgeObject: jest.fn().mockResolvedValue(undefined) };
    organizerApplications = {
      ensureApprovedApplicationForOverride: jest
        .fn()
        .mockResolvedValue(undefined),
    };
    service = new AdminUsersService(
      prisma as never,
      audit as never,
      {
        resetMfaForUser: jest.fn().mockResolvedValue({ reset: true }),
      } as never,
      organizerApplications as never,
      permissions as never,
      avatars as never,
    );
  });

  describe('listAdminsPage (TTW-318)', () => {
    const adminRow = {
      id: 'a1',
      email: 'boss@x.com',
      firstName: 'Ada',
      lastName: 'Boss',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
      lastLoginAt: new Date('2026-02-01T00:00:00Z'),
      adminMfaCredential: { enabledAt: new Date('2026-01-02T00:00:00Z') },
    };

    it('lists only non-deleted ADMIN accounts and returns the page envelope', async () => {
      prisma.user.findMany.mockResolvedValue([adminRow]);
      prisma.user.count.mockResolvedValue(23);
      const result = await service.listAdminsPage({});
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        role: UserRole.ADMIN,
        status: { not: UserStatus.DELETED },
      });
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
      expect(args.skip).toBe(0);
      expect(args.take).toBe(10);
      expect(prisma.user.count).toHaveBeenCalledWith({ where: args.where });
      expect(result).toMatchObject({
        total: 23,
        page: 1,
        limit: 10,
        totalPages: 3,
      });
      expect(result.items).toHaveLength(1);
    });

    it('turns the MFA credential into a boolean and never returns it', async () => {
      prisma.user.findMany.mockResolvedValue([
        adminRow,
        {
          ...adminRow,
          id: 'a2',
          lastLoginAt: null,
          adminMfaCredential: { enabledAt: null },
        },
        { ...adminRow, id: 'a3', adminMfaCredential: null },
      ]);
      prisma.user.count.mockResolvedValue(3);
      const { items } = await service.listAdminsPage({});
      expect(items.map((i) => i.mfaEnabled)).toEqual([true, false, false]);
      expect(items[1].lastLoginAt).toBeNull();
      for (const item of items) {
        expect(item).not.toHaveProperty('adminMfaCredential');
        expect(item).not.toHaveProperty('passwordHash');
        expect(item).not.toHaveProperty('avatarKey');
      }
    });

    it('only selects the MFA enablement date, never a secret', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listAdminsPage({});
      const select = prisma.user.findMany.mock.calls[0][0].select;
      expect(select.adminMfaCredential).toEqual({
        select: { enabledAt: true },
      });
      expect(select).not.toHaveProperty('passwordHash');
      expect(select).not.toHaveProperty('avatarKey');
    });

    it('skips earlier pages and clamps limit to 50', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      const result = await service.listAdminsPage({ page: 3, limit: 500 });
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.take).toBe(50);
      expect(args.skip).toBe(100);
      expect(result.totalPages).toBe(1);
    });

    it('filters by status and searches email or name', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listAdminsPage({
        q: '  ada ',
        status: UserStatus.SUSPENDED,
      });
      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.role).toBe(UserRole.ADMIN);
      expect(where.status).toBe(UserStatus.SUSPENDED);
      expect(where.OR).toHaveLength(3);
      expect(where.OR[0]).toEqual({
        email: { contains: 'ada', mode: 'insensitive' },
      });
    });

    it('ignores a DELETED status even if a caller bypasses the DTO', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listAdminsPage({ status: UserStatus.DELETED });
      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.status).toEqual({ not: UserStatus.DELETED });
    });

    it('never lets a caller widen the list to other roles (TTW-318)', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listAdminsPage({ role: UserRole.CUSTOMER } as never);
      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.role).toBe(UserRole.ADMIN);
    });

    it('ignores a blank search', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listAdminsPage({ q: '   ' });
      expect(prisma.user.findMany.mock.calls[0][0].where).not.toHaveProperty(
        'OR',
      );
    });
  });

  describe('listUsersPage', () => {
    const row = {
      id: 'u1',
      email: 'a@x.com',
      firstName: 'A',
      lastName: 'B',
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: null,
    };

    it('never lists admins or deleted users and returns the page envelope', async () => {
      prisma.user.findMany.mockResolvedValue([row]);
      prisma.user.count.mockResolvedValue(23);
      const result = await service.listUsersPage({});
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        status: { not: UserStatus.DELETED },
        role: { not: UserRole.ADMIN },
      });
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
      expect(args.skip).toBe(0);
      expect(args.take).toBe(10);
      expect(prisma.user.count).toHaveBeenCalledWith({ where: args.where });
      expect(result).toEqual({
        items: [row],
        total: 23,
        page: 1,
        limit: 10,
        totalPages: 3,
      });
    });

    it('skips earlier pages and clamps limit to 50', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      const result = await service.listUsersPage({ page: 3, limit: 500 });
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.take).toBe(50);
      expect(args.skip).toBe(100);
      expect(result.totalPages).toBe(1);
    });

    it('filters by role and status and searches email or name', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listUsersPage({
        q: '  ann ',
        role: UserRole.ORGANIZER,
        status: UserStatus.SUSPENDED,
      });
      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.role).toBe(UserRole.ORGANIZER);
      expect(where.status).toBe(UserStatus.SUSPENDED);
      expect(where.OR).toHaveLength(3);
      expect(where.OR[0]).toEqual({
        email: { contains: 'ann', mode: 'insensitive' },
      });
    });

    it('ignores a DELETED status even if a caller bypasses the DTO', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listUsersPage({ status: UserStatus.DELETED });
      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.status).toEqual({ not: UserStatus.DELETED });
    });

    it('never lets a caller ask for ADMIN through the role filter', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      prisma.user.count.mockResolvedValue(0);
      await service.listUsersPage({ role: UserRole.ADMIN });
      const where = prisma.user.findMany.mock.calls[0][0].where;
      expect(where.role).toEqual({ not: UserRole.ADMIN });
    });
  });

  describe('searchUsers', () => {
    it('excludes deleted users and orders newest first (current behaviour)', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.searchUsers();
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ status: { not: UserStatus.DELETED } });
      expect(args.orderBy).toEqual({ createdAt: 'desc' });
      expect(args.take).toBe(50);
    });

    it('matches email or name and clamps take to 1..100', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.searchUsers('  ann ', 500);
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.take).toBe(100);
      expect(args.where.OR).toHaveLength(3);
      expect(args.where.OR[0]).toEqual({
        email: { contains: 'ann', mode: 'insensitive' },
      });
    });

    it('filters by role when given', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.searchUsers(undefined, 50, UserRole.ADMIN);
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        status: { not: UserStatus.DELETED },
        role: UserRole.ADMIN,
      });
    });

    it('excludes a role when excludeRole is given', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.searchUsers('ann', 20, undefined, UserRole.ADMIN);
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where.role).toEqual({ not: UserRole.ADMIN });
      expect(args.where.OR).toHaveLength(3);
    });

    it('role wins over excludeRole when both are given', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.searchUsers(
        undefined,
        20,
        UserRole.ORGANIZER,
        UserRole.ADMIN,
      );
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where.role).toBe(UserRole.ORGANIZER);
    });

    it('combines the role filter with the text search', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.searchUsers('ann', 50, UserRole.ADMIN);
      const args = prisma.user.findMany.mock.calls[0][0];
      expect(args.where.role).toBe(UserRole.ADMIN);
      expect(args.where.OR).toHaveLength(3);
    });
  });

  it('setUserRole throws when user missing', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.setUserRole('a1', UserRole.ADMIN, 'missing', UserRole.CUSTOMER),
    ).rejects.toThrow(NotFoundException);
  });

  it('setUserRole returns unchanged when role already matches', async () => {
    const row = {
      id: 'u1',
      email: 'a@x.com',
      firstName: 'A',
      lastName: 'B',
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: null,
    };
    prisma.user.findFirst.mockResolvedValue(row);
    const result = await service.setUserRole(
      'admin',
      UserRole.ADMIN,
      'u1',
      UserRole.CUSTOMER,
    );
    expect(result).toEqual(row);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('setUserRole blocks demoting the last admin', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'u1',
      email: 'admin@x.com',
      firstName: 'A',
      lastName: 'B',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: null,
    });
    prisma.user.count.mockResolvedValue(1);
    await expect(
      service.setUserRole('a1', UserRole.ADMIN, 'u1', UserRole.CUSTOMER),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  describe('granting ADMIN (TTW-316)', () => {
    const customer = {
      id: 'u3',
      email: 'c@x.com',
      firstName: 'C',
      lastName: 'D',
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: new Date(),
    };

    it('refuses to grant ADMIN and points to invitations, even for a verified active account with a reason', async () => {
      prisma.user.findFirst.mockResolvedValue(customer);
      const attempt = service.setUserRole(
        'a1',
        UserRole.ADMIN,
        'u3',
        UserRole.ADMIN,
        'Joins the support team on 2026-12-05.',
      );
      await expect(attempt).rejects.toThrow(BadRequestException);
      await expect(attempt).rejects.toThrow(/invit/i);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.authToken.deleteMany).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('also refuses ADMIN for an account that is already an admin (always 400, never a silent 200)', async () => {
      prisma.user.findFirst.mockResolvedValue({
        ...customer,
        role: UserRole.ADMIN,
      });
      await expect(
        service.setUserRole('a1', UserRole.ADMIN, 'u3', UserRole.ADMIN),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('refuses to demote an admin to any role and points to the deletion route (TTW-320)', async () => {
      prisma.user.findFirst.mockResolvedValue({
        ...customer,
        role: UserRole.ADMIN,
      });
      for (const role of [UserRole.CUSTOMER, UserRole.ORGANIZER]) {
        const attempt = service.setUserRole('a1', UserRole.ADMIN, 'u3', role);
        await expect(attempt).rejects.toThrow(BadRequestException);
        await expect(attempt).rejects.toThrow(/delete/i);
      }
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });
  });

  it('setUserRole updates role, clears refresh tokens and sessions, audits', async () => {
    const before = {
      id: 'u2',
      email: 'b@x.com',
      firstName: 'B',
      lastName: 'C',
      role: UserRole.ORGANIZER,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: new Date(),
    };
    const after = { ...before, role: UserRole.CUSTOMER };
    prisma.user.findFirst.mockResolvedValue(before);
    prisma.user.update.mockResolvedValue(after);

    const result = await service.setUserRole(
      'admin-1',
      UserRole.ADMIN,
      'u2',
      UserRole.CUSTOMER,
      'No longer runs any fundraiser',
    );

    expect(result.role).toBe(UserRole.CUSTOMER);
    expect(prisma.authToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u2', tokenType: TokenType.REFRESH },
    });
    expect(prisma.authSession.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u2', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: 'admin.user.role_updated',
        entityId: 'u2',
        before: { role: UserRole.ORGANIZER },
        after: { role: UserRole.CUSTOMER },
      }),
    );
  });

  describe('resetUserMfa hierarchy (TTW-317)', () => {
    it('refuses to reset the MFA of an admin whose role has permissions the actor lacks', async () => {
      permissions.forUser.mockResolvedValue(new Set(['admins.reset_mfa']));
      prisma.user.findFirst.mockResolvedValue({
        adminRole: { permissions: [{ permission: 'roles.manage' }] },
      });
      const reset = jest.fn();
      const svc = new AdminUsersService(
        prisma as never,
        audit as never,
        { resetMfaForUser: reset } as never,
        organizerApplications as never,
        permissions as never,
        avatars as never,
      );
      await expect(
        svc.resetUserMfa('actor', UserRole.ADMIN, 'target'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(reset).not.toHaveBeenCalled();
    });

    it('allows it when the actor holds every permission of the target role', async () => {
      permissions.forUser.mockResolvedValue(
        new Set(['admins.reset_mfa', 'admins.invite']),
      );
      prisma.user.findFirst.mockResolvedValue({
        adminRole: { permissions: [{ permission: 'admins.invite' }] },
      });
      const reset = jest.fn().mockResolvedValue({ reset: true });
      const svc = new AdminUsersService(
        prisma as never,
        audit as never,
        { resetMfaForUser: reset } as never,
        organizerApplications as never,
        permissions as never,
        avatars as never,
      );
      await expect(
        svc.resetUserMfa('actor', UserRole.ADMIN, 'target'),
      ).resolves.toEqual({ reset: true });
    });
  });

  describe('deleteAdmin (TTW-320)', () => {
    const reason = 'Left the company on 2026-12-06.';
    const target = {
      id: 'adm2',
      email: 'second@x.com',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      avatarKey: null as string | null,
    };

    beforeEach(() => {
      prisma.user.findFirst.mockResolvedValue(target);
      prisma.user.count.mockResolvedValue(1); // another ACTIVE admin remains
      prisma.user.update.mockResolvedValue({});
    });

    it('turns the account into a tombstone: DELETED, address freed, no password, no personal data', async () => {
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'adm2' },
        data: expect.objectContaining({
          status: UserStatus.DELETED,
          email: 'deleted_adm2@privacy.invalid',
          passwordHash: null,
          firstName: 'Deleted',
          lastName: 'User',
          phone: null,
          emailVerifiedAt: null,
          avatarKey: null,
        }),
      });
    });

    it('signs the person out everywhere and removes every way back in', async () => {
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(prisma.authSession.updateMany).toHaveBeenCalledWith({
        where: { userId: 'adm2', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(prisma.authToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'adm2' },
      });
      expect(prisma.adminMfaRecoveryCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'adm2' },
      });
      expect(prisma.adminMfaCredential.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'adm2' },
      });
      expect(prisma.userOAuthAccount.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'adm2' },
      });
    });

    it('takes the admin lock inside the transaction before checking anything', async () => {
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.user.findFirst.mock.invocationCallOrder[0],
      );
    });

    it('audits once, with actor, target and reason, and never the email', async () => {
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(audit.log).toHaveBeenCalledTimes(1);
      const [entry, db] = audit.log.mock.calls[0];
      expect(entry).toMatchObject({
        eventName: 'admin.user.deleted',
        action: 'DELETE',
        entityType: 'User',
        entityId: 'adm2',
        actorUserId: 'adm1',
        actorRole: UserRole.ADMIN,
        targetId: 'adm2',
      });
      expect(JSON.stringify(entry)).not.toContain('second@x.com');
      expect(JSON.stringify(entry)).toContain(reason);
      expect(db).toBe(prisma); // written in the same transaction as the deletion
    });

    it('works without a reason and records none', async () => {
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2');
      expect(audit.log.mock.calls[0][0].metadata).toEqual({ reason: null });
    });

    it('deletes the profile picture from the store once the transaction is committed', async () => {
      prisma.user.findUnique.mockResolvedValue({
        avatarKey: 'avatars/adm2.png',
      });
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(avatars.purgeObject).toHaveBeenCalledWith('avatars/adm2.png');
      expect(avatars.purgeObject.mock.invocationCallOrder[0]).toBeGreaterThan(
        prisma.$transaction.mock.invocationCallOrder[0],
      );
    });

    it('refuses to delete the signed-in admin', async () => {
      await expect(
        service.deleteAdmin('adm2', UserRole.ADMIN, 'adm2', reason),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('refuses to delete the last active admin', async () => {
      prisma.user.count.mockResolvedValue(0);
      await expect(
        service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
      ).rejects.toThrow(/only admin|last admin/i);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
    });

    it('counts only ACTIVE admins other than the target when checking the last-admin rule', async () => {
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(prisma.user.count).toHaveBeenCalledWith({
        where: {
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
          id: { not: 'adm2' },
        },
      });
    });

    it('never deletes a customer or an organiser', async () => {
      for (const role of [UserRole.CUSTOMER, UserRole.ORGANIZER]) {
        prisma.user.findFirst.mockResolvedValue({ ...target, role });
        await expect(
          service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
        ).rejects.toThrow(BadRequestException);
      }
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses an actor who does not hold admins.manage (TTW-317)', async () => {
      permissions.forUser.mockResolvedValue(new Set(['admins.invite']));
      await expect(
        service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses to delete an admin whose role is more powerful than the actor (TTW-317)', async () => {
      permissions.forUser.mockResolvedValue(new Set(['admins.manage']));
      prisma.user.findFirst.mockResolvedValue({
        ...target,
        adminRole: { permissions: [{ permission: 'roles.manage' }] },
      });
      await expect(
        service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('refuses to delete the last holder of roles.manage (TTW-317)', async () => {
      prisma.user.findFirst.mockResolvedValue({
        ...target,
        adminRole: { permissions: [{ permission: 'roles.manage' }] },
      });
      // another ACTIVE admin remains, but none of them can manage roles
      prisma.user.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
      await expect(
        service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('takes the same lock as role changes and clears the admin role (TTW-317)', async () => {
      expect(ADMIN_ACCOUNT_DELETE_LOCK_KEY).toBe(ADMIN_ROLE_CHANGE_LOCK_KEY);
      await service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'adm2' },
        data: expect.objectContaining({ adminRoleId: null }),
      });
    });

    it('answers 404 for an unknown or already deleted account (a second removal)', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'adm2', status: { not: UserStatus.DELETED } },
        }),
      );
    });

    it.each(['order', 'campaign', 'payout', 'design'] as const)(
      'blocks with 409 (and changes nothing) when the account owns %s data',
      async (model) => {
        prisma[model].count.mockResolvedValue(1);
        await expect(
          service.deleteAdmin('adm1', UserRole.ADMIN, 'adm2', reason),
        ).rejects.toThrow(ConflictException);
        expect(prisma.user.update).not.toHaveBeenCalled();
        expect(audit.log).not.toHaveBeenCalled();
      },
    );
  });

  it('resetUserMfa delegates to AdminMfaService', async () => {
    const adminMfa = {
      resetMfaForUser: jest.fn().mockResolvedValue({ reset: true }),
    };
    const svc = new AdminUsersService(
      prisma as never,
      audit as never,
      adminMfa as never,
      organizerApplications as never,
      { forUser: jest.fn().mockResolvedValue(new Set()) } as never,
      avatars as never,
    );
    await expect(
      svc.resetUserMfa('actor', UserRole.ADMIN, 'target'),
    ).resolves.toEqual({ reset: true });
    expect(adminMfa.resetMfaForUser).toHaveBeenCalledWith(
      'actor',
      UserRole.ADMIN,
      'target',
    );
  });

  describe('with the fundraising switch off (TTW-360)', () => {
    const original = process.env.FUNDRAISING_ENABLED;
    const customer = { id: 'u3', role: UserRole.CUSTOMER };

    beforeEach(() => {
      process.env.FUNDRAISING_ENABLED = 'false';
    });

    afterEach(() => {
      if (original === undefined) delete process.env.FUNDRAISING_ENABLED;
      else process.env.FUNDRAISING_ENABLED = original;
    });

    it('refuses to make an account an organizer', async () => {
      prisma.user.findFirst.mockResolvedValue(customer);

      await expect(
        service.setUserRole(
          'admin-1',
          UserRole.ADMIN,
          'u3',
          UserRole.ORGANIZER,
          'Manual promotion after offline KYC review call.',
        ),
      ).rejects.toThrow('Fundraising is switched off');
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  it('setUserRole CUSTOMER→ORGANIZER calls ensureApprovedApplicationForOverride', async () => {
    const before = {
      id: 'u3',
      email: 'c@x.com',
      firstName: 'C',
      lastName: 'D',
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: new Date(),
    };
    const after = { ...before, role: UserRole.ORGANIZER };
    prisma.user.findFirst.mockResolvedValue(before);
    prisma.user.update.mockResolvedValue(after);

    const result = await service.setUserRole(
      'admin-1',
      UserRole.ADMIN,
      'u3',
      UserRole.ORGANIZER,
      'Manual promotion after offline KYC review call.',
    );

    expect(result.role).toBe(UserRole.ORGANIZER);
    expect(
      organizerApplications.ensureApprovedApplicationForOverride,
    ).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        actorUserId: 'admin-1',
        targetUserId: 'u3',
        reason: 'Manual promotion after offline KYC review call.',
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: 'admin.user.role_updated',
        note: 'Admin CUSTOMER→ORGANIZER override',
        before: { role: UserRole.CUSTOMER },
        after: { role: UserRole.ORGANIZER },
      }),
    );
  });

  describe('getUserDetails', () => {
    const row = {
      id: 'u1',
      email: 'ada@example.com',
      _count: { orders: 1, campaigns: 0, designs: 2, payouts: 0 },
      organizerApplications: [] as unknown[],
      addresses: [],
    };

    it('never reads an admin or a deleted account, and renames the counts', async () => {
      prisma.user.findFirst.mockResolvedValue(row);
      await expect(service.getUserDetails('u1')).resolves.toEqual({
        id: 'u1',
        email: 'ada@example.com',
        counts: row._count,
        organizerApplication: null,
        addresses: [],
      });
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'u1',
            role: { not: UserRole.ADMIN },
            status: { not: UserStatus.DELETED },
          },
        }),
      );
    });

    it('returns the latest organizer application', async () => {
      const application = { status: 'PENDING' };
      prisma.user.findFirst.mockResolvedValue({
        ...row,
        organizerApplications: [application],
      });
      await expect(service.getUserDetails('u1')).resolves.toMatchObject({
        organizerApplication: application,
      });
    });

    it('answers 404 when there is no such account', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.getUserDetails('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
