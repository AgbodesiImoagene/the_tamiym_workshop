import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AdminUsersService } from './admin-users.service';
import { TokenType, UserRole } from '../generated/prisma/enums';
import { UserStatus } from '../generated/prisma/client';

describe('AdminUsersService', () => {
  let service: AdminUsersService;
  let prisma: {
    user: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      count: jest.Mock;
      update: jest.Mock;
    };
    authToken: { deleteMany: jest.Mock };
    authSession: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let audit: { log: jest.Mock };
  let organizerApplications: {
    ensureApprovedApplicationForOverride: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      user: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      authToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      authSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      $transaction: jest.fn((fn: (tx: typeof prisma) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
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
    );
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

  describe('granting ADMIN (TTW-314)', () => {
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
    const reason = 'Joins the support team on 2026-12-05.';

    it('refuses an account whose email is not verified', async () => {
      prisma.user.findFirst.mockResolvedValue({
        ...customer,
        emailVerifiedAt: null,
      });
      await expect(
        service.setUserRole('a1', UserRole.ADMIN, 'u3', UserRole.ADMIN, reason),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('refuses an account that is not active', async () => {
      prisma.user.findFirst.mockResolvedValue({
        ...customer,
        status: UserStatus.SUSPENDED,
      });
      await expect(
        service.setUserRole('a1', UserRole.ADMIN, 'u3', UserRole.ADMIN, reason),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a missing or too short reason even if the DTO was bypassed', async () => {
      prisma.user.findFirst.mockResolvedValue(customer);
      await expect(
        service.setUserRole('a1', UserRole.ADMIN, 'u3', UserRole.ADMIN),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.setUserRole(
          'a1',
          UserRole.ADMIN,
          'u3',
          UserRole.ADMIN,
          'short',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('grants ADMIN to a verified active account and keeps the reason in the audit note', async () => {
      prisma.user.findFirst.mockResolvedValue(customer);
      prisma.user.update.mockResolvedValue({
        ...customer,
        role: UserRole.ADMIN,
      });
      const result = await service.setUserRole(
        'a1',
        UserRole.ADMIN,
        'u3',
        UserRole.ADMIN,
        `  ${reason}  `,
      );
      expect(result.role).toBe(UserRole.ADMIN);
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'admin.user.role_updated',
          after: { role: UserRole.ADMIN },
          note: expect.stringContaining(reason),
        }),
      );
    });

    it('does not ask for a reason or verification when removing admin access', async () => {
      prisma.user.findFirst.mockResolvedValue({
        ...customer,
        role: UserRole.ADMIN,
        emailVerifiedAt: null,
      });
      prisma.user.count.mockResolvedValue(2);
      prisma.user.update.mockResolvedValue({
        ...customer,
        role: UserRole.CUSTOMER,
      });
      const result = await service.setUserRole(
        'a1',
        UserRole.ADMIN,
        'u3',
        UserRole.CUSTOMER,
      );
      expect(result.role).toBe(UserRole.CUSTOMER);
    });
  });

  it('setUserRole updates role, clears refresh tokens and sessions, audits', async () => {
    const before = {
      id: 'u2',
      email: 'b@x.com',
      firstName: 'B',
      lastName: 'C',
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      emailVerifiedAt: new Date(),
    };
    const after = { ...before, role: UserRole.ADMIN };
    prisma.user.findFirst.mockResolvedValue(before);
    prisma.user.update.mockResolvedValue(after);

    const result = await service.setUserRole(
      'admin-1',
      UserRole.ADMIN,
      'u2',
      UserRole.ADMIN,
      'Joins the support team.',
    );

    expect(result.role).toBe(UserRole.ADMIN);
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
        before: { role: UserRole.CUSTOMER },
        after: { role: UserRole.ADMIN },
      }),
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
});
