import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { UserRole, UserStatus } from '../generated/prisma/enums';
import {
  ADMIN_INVITATION_MAX_PENDING,
  ADMIN_INVITATION_RESEND_COOLDOWN_MS,
  ADMIN_INVITATION_TTL_MS,
  JOB_ADMIN_INVITATION_ACCEPTED_EMAIL,
  JOB_ADMIN_INVITATION_EMAIL,
  AUTH_LINK_JOB_OPTIONS,
} from '../constants';
import {
  AdminInvitationsService,
  INVALID_ADMIN_INVITATION_CODE,
} from './admin-invitations.service';
import { hashAuthToken } from './auth-token.crypto';
import type { RequestUser } from './strategies/jwt.strategy';

const actor = {
  id: 'admin-1',
  email: 'boss@tamiym.com',
  role: UserRole.ADMIN,
  firstName: 'Ada',
  lastName: 'Boss',
} as RequestUser;

const dto = {
  email: '  New.Admin@Example.COM ',
  firstName: 'Nia',
  lastName: 'Okoro',
  reason: 'Joins the support rota',
  adminRoleId: 'role-manager',
};

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inv-1',
    email: 'new.admin@example.com',
    firstName: 'Nia',
    lastName: 'Okoro',
    reason: 'Joins the support rota',
    tokenHash: 'hash',
    expiresAt: new Date(Date.now() + 60_000),
    invitedById: 'admin-1',
    adminRoleId: 'role-manager',
    createdAt: new Date(Date.now() - 10 * 60_000),
    ...overrides,
  };
}

function uniqueViolation() {
  return new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

describe('AdminInvitationsService (TTW-315)', () => {
  let service: AdminInvitationsService;
  let prisma: {
    user: { findUnique: jest.Mock; create: jest.Mock };
    adminRole: { findUnique: jest.Mock };
    adminInvitation: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      deleteMany: jest.Mock;
    };
    $executeRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  let audit: { log: jest.Mock };
  let mailQueue: { add: jest.Mock };
  let config: { get: jest.Mock };
  let permissions: { forUser: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), create: jest.fn() },
      adminRole: { findUnique: jest.fn() },
      adminInvitation: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    permissions = {
      forUser: jest
        .fn()
        .mockResolvedValue(new Set(['admins.invite', 'admins.manage'])),
    };
    mailQueue = { add: jest.fn().mockResolvedValue(undefined) };
    config = {
      get: jest.fn((key: string, fallback?: unknown) =>
        key === 'ADMIN_APP_URL' ? 'https://admin.example.com' : fallback,
      ),
    };
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.adminRole.findUnique.mockResolvedValue({
      id: 'role-manager',
      permissions: [{ permission: 'admins.invite' }],
    });
    prisma.adminInvitation.findUnique.mockResolvedValue(null);
    prisma.adminInvitation.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(row({ ...data, id: 'inv-new' })),
    );
    service = new AdminInvitationsService(
      prisma as never,
      audit as never,
      config as never,
      permissions as never,
      mailQueue as never,
    );
  });

  describe('create', () => {
    it('refuses callers the invite seam rejects', async () => {
      await expect(
        service.create({ ...actor, role: UserRole.CUSTOMER }, dto),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
    });

    it('refuses an admin whose role lacks admins.invite (TTW-317)', async () => {
      permissions.forUser.mockResolvedValue(new Set(['admins.manage']));
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
    });

    it('refuses to invite with a role carrying permissions the inviter lacks (anti-escalation)', async () => {
      prisma.adminRole.findUnique.mockResolvedValue({
        id: 'role-super',
        permissions: [
          { permission: 'admins.invite' },
          { permission: 'roles.manage' },
        ],
      });
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('rejects an unknown role', async () => {
      prisma.adminRole.findUnique.mockResolvedValue(null);
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('stores the role on the invitation', async () => {
      await service.create(actor, dto);
      expect(
        prisma.adminInvitation.create.mock.calls[0][0].data.adminRoleId,
      ).toBe('role-manager');
    });

    it('refuses an email that already has an account, whatever its status', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        status: UserStatus.DELETED,
      });
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      // No status filter: deleted accounts count.
      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { email: 'new.admin@example.com' },
        }),
      );
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('stores a digest, a 3-day expiry and the normalised email, and queues the link in the URL fragment', async () => {
      const view = await service.create(actor, dto);

      const data = prisma.adminInvitation.create.mock.calls[0][0].data;
      expect(data.email).toBe('new.admin@example.com');
      expect(data.invitedById).toBe('admin-1');
      expect(data.reason).toBe('Joins the support rota');
      const ttl = data.expiresAt.getTime() - Date.now();
      expect(ttl).toBeGreaterThan(ADMIN_INVITATION_TTL_MS - 5_000);
      expect(ttl).toBeLessThanOrEqual(ADMIN_INVITATION_TTL_MS);

      const [jobName, payload, options] = mailQueue.add.mock.calls[0];
      expect(jobName).toBe(JOB_ADMIN_INVITATION_EMAIL);
      expect(options).toBe(AUTH_LINK_JOB_OPTIONS);
      const url = new URL(payload.inviteUrl);
      expect(url.origin).toBe('https://admin.example.com');
      expect(url.pathname).toBe('/auth/accept-invite');
      expect(url.search).toBe('');
      const token = new URLSearchParams(url.hash.slice(1)).get('token');
      expect(token).toMatch(/^[0-9a-f]{64}$/);
      expect(data.tokenHash).toBe(hashAuthToken(token as string));
      expect(data.tokenHash).not.toBe(token);
      expect(payload.to).toBe('new.admin@example.com');
      expect(payload.invitationId).toBe('inv-new');
      expect(payload.expiresAt).toBe(data.expiresAt.toISOString());

      // Nothing the caller gets back can open the invitation.
      expect(JSON.stringify(view)).not.toContain(token as string);
      expect(JSON.stringify(view)).not.toContain(data.tokenHash);
      expect(view).not.toHaveProperty('tokenHash');
    });

    it('builds the link from configuration only and falls back to the first admin origin', async () => {
      config.get.mockImplementation((key: string) =>
        key === 'AUTH_ADMIN_ORIGINS'
          ? 'https://console.example.com, https://other.example.com'
          : undefined,
      );
      await service.create(actor, dto);
      const payload = mailQueue.add.mock.calls[0][1];
      expect(new URL(payload.inviteUrl).origin).toBe(
        'https://console.example.com',
      );
    });

    it('audits the creation without the token, the link or the full address', async () => {
      await service.create(actor, dto);
      const entry = audit.log.mock.calls[0][0];
      expect(entry.eventName).toBe('admin.invitation.created');
      expect(entry.actorUserId).toBe('admin-1');
      expect(entry.metadata).toEqual({
        invitationId: 'inv-new',
        emailDomain: 'example.com',
        reason: 'Joins the support rota',
        adminRoleId: 'role-manager',
      });
      const text = JSON.stringify(entry);
      const token = new URLSearchParams(
        new URL(mailQueue.add.mock.calls[0][1].inviteUrl).hash.slice(1),
      ).get('token') as string;
      expect(text).not.toContain(token);
      expect(text).not.toContain('new.admin@');
      // Audit is written in the same transaction as the row.
      expect(audit.log.mock.calls[0][1]).toBe(prisma);
    });

    it('serialises creations with an advisory lock before reading the cap', async () => {
      await service.create(actor, dto);
      // The role-change lock first, then the invitation lock.
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
      expect(prisma.$executeRaw.mock.invocationCallOrder[1]).toBeLessThan(
        prisma.adminInvitation.count.mock.invocationCallOrder[0],
      );
    });

    it('replaces a pending invitation for the same email: the old row (and link) is deleted first', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(row());
      await service.create(actor, dto);
      expect(prisma.adminInvitation.deleteMany).toHaveBeenCalledWith({
        where: { email: 'new.admin@example.com' },
      });
      expect(
        prisma.adminInvitation.deleteMany.mock.invocationCallOrder[0],
      ).toBeLessThan(prisma.adminInvitation.create.mock.invocationCallOrder[0]);
      // A resend does not change how many are pending: the cap is not consulted.
      expect(prisma.adminInvitation.count).not.toHaveBeenCalled();
    });

    it('refuses a resend inside the cooldown with 429 and changes nothing', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({
          createdAt: new Date(
            Date.now() - ADMIN_INVITATION_RESEND_COOLDOWN_MS + 5_000,
          ),
        }),
      );
      const error = await service.create(actor, dto).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(prisma.adminInvitation.deleteMany).not.toHaveBeenCalled();
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('allows a resend once the cooldown has passed', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({
          createdAt: new Date(
            Date.now() - ADMIN_INVITATION_RESEND_COOLDOWN_MS - 1_000,
          ),
        }),
      );
      await service.create(actor, dto);
      expect(prisma.adminInvitation.create).toHaveBeenCalledTimes(1);
    });

    it('re-inviting an EXPIRED address counts against the pending cap (TTW-318)', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ expiresAt: new Date(Date.now() - 60_000) }),
      );
      prisma.adminInvitation.count.mockResolvedValue(
        ADMIN_INVITATION_MAX_PENDING,
      );
      const error = await service.create(actor, dto).catch((e: unknown) => e);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('re-inviting an EXPIRED address is allowed while a slot is free (TTW-318)', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ expiresAt: new Date(Date.now() - 60_000) }),
      );
      prisma.adminInvitation.count.mockResolvedValue(
        ADMIN_INVITATION_MAX_PENDING - 1,
      );
      await service.create(actor, dto);
      expect(prisma.adminInvitation.deleteMany).toHaveBeenCalledWith({
        where: { email: 'new.admin@example.com' },
      });
      expect(prisma.adminInvitation.create).toHaveBeenCalledTimes(1);
    });

    it('refuses a new email once the pending cap is reached', async () => {
      prisma.adminInvitation.count.mockResolvedValue(
        ADMIN_INVITATION_MAX_PENDING,
      );
      const error = await service.create(actor, dto).catch((e: unknown) => e);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(prisma.adminInvitation.count).toHaveBeenCalledWith({
        where: { expiresAt: { gt: expect.any(Date) } },
      });
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
    });

    it('accepts the last free slot', async () => {
      prisma.adminInvitation.count.mockResolvedValue(
        ADMIN_INVITATION_MAX_PENDING - 1,
      );
      await service.create(actor, dto);
      expect(prisma.adminInvitation.create).toHaveBeenCalledTimes(1);
    });

    it('turns a unique-email race lost to a customer sign-up into the same 409', async () => {
      prisma.$transaction.mockRejectedValue(uniqueViolation());
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('re-checks for an account inside the locked transaction (an accept may have committed after the first check)', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'just-created' });
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('removes the invitation again when the mail cannot be queued, and reports the failure', async () => {
      mailQueue.add.mockRejectedValue(new Error('redis down'));
      await expect(service.create(actor, dto)).rejects.toThrow('redis down');
      expect(prisma.adminInvitation.deleteMany).toHaveBeenLastCalledWith({
        where: { id: 'inv-new' },
      });
    });
  });

  describe('list', () => {
    it('returns pending, unexpired invitations without any secret', async () => {
      prisma.adminInvitation.findMany.mockResolvedValue([
        {
          ...row(),
          invitedBy: { id: 'admin-1', firstName: 'Ada', lastName: 'Boss' },
        },
      ]);
      const result = await service.list(actor);
      const args = prisma.adminInvitation.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ expiresAt: { gt: expect.any(Date) } });
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
      expect(result).toHaveLength(1);
      expect(result[0]).not.toHaveProperty('tokenHash');
      expect(result[0].invitedBy).toEqual({
        id: 'admin-1',
        firstName: 'Ada',
        lastName: 'Boss',
      });
    });

    it('refuses callers the invite seam rejects', async () => {
      await expect(
        service.list({ ...actor, role: UserRole.ORGANIZER }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('listPage (TTW-318)', () => {
    const pendingRow = {
      ...row(),
      invitedBy: { id: 'admin-1', firstName: 'Ada', lastName: 'Boss' },
    };
    const expiredRow = {
      ...row({
        id: 'inv-2',
        email: 'late@example.com',
        expiresAt: new Date(Date.now() - 60_000),
      }),
      invitedBy: null,
    };

    beforeEach(() => {
      prisma.adminInvitation.count.mockResolvedValue(0);
    });

    it('returns the page envelope, newest first, with each row marked PENDING or EXPIRED and no secret', async () => {
      prisma.adminInvitation.findMany.mockResolvedValue([
        pendingRow,
        expiredRow,
      ]);
      prisma.adminInvitation.count.mockResolvedValue(23);
      const result = await service.listPage(actor, {});
      const args = prisma.adminInvitation.findMany.mock.calls[0][0];
      expect(args.where).toEqual({});
      expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
      expect(args.skip).toBe(0);
      expect(args.take).toBe(10);
      expect(prisma.adminInvitation.count).toHaveBeenCalledWith({
        where: args.where,
      });
      expect(result).toMatchObject({
        total: 23,
        page: 1,
        limit: 10,
        totalPages: 3,
      });
      expect(result.items.map((i) => i.status)).toEqual(['PENDING', 'EXPIRED']);
      expect(result.items[1].invitedBy).toBeNull();
      for (const item of result.items) {
        expect(item).not.toHaveProperty('tokenHash');
      }
      expect(args.select).not.toHaveProperty('tokenHash');
    });

    it('filters PENDING as not yet expired and EXPIRED as already expired', async () => {
      prisma.adminInvitation.findMany.mockResolvedValue([]);
      await service.listPage(actor, { status: 'PENDING' });
      await service.listPage(actor, { status: 'EXPIRED' });
      const [pending, expired] = prisma.adminInvitation.findMany.mock.calls.map(
        (c: [{ where: Record<string, unknown> }]) => c[0].where,
      );
      expect(pending).toEqual({ expiresAt: { gt: expect.any(Date) } });
      expect(expired).toEqual({ expiresAt: { lte: expect.any(Date) } });
    });

    it('searches email and names, skips earlier pages and clamps the limit', async () => {
      prisma.adminInvitation.findMany.mockResolvedValue([]);
      const result = await service.listPage(actor, {
        q: '  nia ',
        page: 3,
        limit: 500,
      });
      const args = prisma.adminInvitation.findMany.mock.calls[0][0];
      expect(args.take).toBe(50);
      expect(args.skip).toBe(100);
      expect(args.where.OR).toHaveLength(3);
      expect(args.where.OR[0]).toEqual({
        email: { contains: 'nia', mode: 'insensitive' },
      });
      expect(result.totalPages).toBe(1);
    });

    it('combines the search and the status filter', async () => {
      prisma.adminInvitation.findMany.mockResolvedValue([]);
      await service.listPage(actor, { q: 'nia', status: 'EXPIRED' });
      const where = prisma.adminInvitation.findMany.mock.calls[0][0].where;
      expect(where.expiresAt).toEqual({ lte: expect.any(Date) });
      expect(where.OR).toHaveLength(3);
    });

    it('refuses callers the invite seam rejects', async () => {
      await expect(
        service.listPage({ ...actor, role: UserRole.ORGANIZER }, {}),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.adminInvitation.findMany).not.toHaveBeenCalled();
    });
  });

  describe('hierarchy over pending invitations (TTW-317)', () => {
    const roles: Record<string, { id: string; permissions: unknown[] }> = {
      'role-manager': {
        id: 'role-manager',
        permissions: [{ permission: 'admins.invite' }],
      },
      'role-super': {
        id: 'role-super',
        permissions: [{ permission: 'roles.manage' }],
      },
    };

    beforeEach(() => {
      prisma.adminRole.findUnique.mockImplementation(
        ({ where }: { where: { id: string } }) =>
          Promise.resolve(roles[where.id] ?? null),
      );
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ adminRoleId: 'role-super' }),
      );
    });

    it('refuses to revoke an invitation carrying a role above the actor', async () => {
      await expect(service.revoke(actor, 'inv-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.adminInvitation.deleteMany).not.toHaveBeenCalled();
    });

    it('refuses to replace it with a lower role', async () => {
      await expect(service.create(actor, dto)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.adminInvitation.deleteMany).not.toHaveBeenCalled();
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
    });
  });

  describe('revoke', () => {
    it('deletes the invitation and audits it', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(row());
      await service.revoke(actor, 'inv-1');
      expect(prisma.adminInvitation.deleteMany).toHaveBeenCalledWith({
        where: { id: 'inv-1' },
      });
      const entry = audit.log.mock.calls[0][0];
      expect(entry.eventName).toBe('admin.invitation.revoked');
      expect(entry.entityId).toBe('inv-1');
      expect(entry.actorUserId).toBe('admin-1');
      expect(JSON.stringify(entry)).not.toContain('new.admin@');
    });

    it('answers 404 when the invitation is gone (already used, revoked or replaced)', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(row());
      prisma.adminInvitation.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.revoke(actor, 'inv-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('refuses callers the invite seam rejects', async () => {
      await expect(
        service.revoke({ ...actor, role: UserRole.CUSTOMER }, 'inv-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('accept', () => {
    const token = 'a'.repeat(64);
    const accepted = { id: 'user-new', email: 'new.admin@example.com' };

    beforeEach(() => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ tokenHash: hashAuthToken(token) }),
      );
      prisma.user.create.mockResolvedValue(accepted);
      prisma.user.findUnique.mockResolvedValue({
        email: 'boss@tamiym.com',
        firstName: 'Ada',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      });
    });

    async function expectGeneric(promise: Promise<unknown>) {
      const error = await promise.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        statusCode: 400,
        code: INVALID_ADMIN_INVITATION_CODE,
        message: 'This invitation link is invalid or has expired',
      });
    }

    it('looks the link up by its digest, never by the raw token', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');
      expect(prisma.adminInvitation.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashAuthToken(token) },
      });
    });

    it('consumes the invitation conditionally and creates one verified, active ADMIN with a bcrypt hash', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');

      expect(prisma.adminInvitation.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'inv-1',
          tokenHash: hashAuthToken(token),
          expiresAt: { gt: expect.any(Date) },
        },
      });
      const data = prisma.user.create.mock.calls[0][0].data;
      expect(data.email).toBe('new.admin@example.com');
      expect(data.role).toBe(UserRole.ADMIN);
      expect(data.status).toBe(UserStatus.ACTIVE);
      expect(data.emailVerifiedAt).toBeInstanceOf(Date);
      expect(data.firstName).toBe('Nia');
      expect(data.lastName).toBe('Okoro');
      expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(data.passwordHash).not.toContain('Str0ng!Passw0rd');
      expect(
        prisma.adminInvitation.deleteMany.mock.invocationCallOrder[0],
      ).toBeLessThan(prisma.user.create.mock.invocationCallOrder[0]);
    });

    it('audits the acceptance with the new account as actor and no secret', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');
      const entry = audit.log.mock.calls[0][0];
      expect(entry.eventName).toBe('admin.invitation.accepted');
      expect(entry.actorUserId).toBe('user-new');
      expect(entry.actorRole).toBe(UserRole.ADMIN);
      const text = JSON.stringify(entry);
      expect(text).not.toContain(token);
      expect(text).not.toContain('Str0ng');
      expect(text).not.toContain('tokenHash');
      expect(audit.log.mock.calls[0][1]).toBe(prisma);
    });

    it('tells the inviter by email, after the commit, without the link', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');
      const [jobName, payload] = mailQueue.add.mock.calls[0];
      expect(jobName).toBe(JOB_ADMIN_INVITATION_ACCEPTED_EMAIL);
      expect(payload).toEqual({
        to: 'boss@tamiym.com',
        inviterFirstName: 'Ada',
        inviteeName: 'Nia Okoro',
        inviteeEmail: 'new.admin@example.com',
      });
      expect(JSON.stringify(payload)).not.toContain(token);
    });

    it('still succeeds when the inviter notice cannot be queued', async () => {
      mailQueue.add.mockRejectedValue(new Error('redis down'));
      await expect(
        service.accept(token, 'Str0ng!Passw0rd'),
      ).resolves.toBeDefined();
    });

    it('refuses (generic error) an invitation that carries no role, such as one sent before TTW-317', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ tokenHash: hashAuthToken(token), adminRoleId: null }),
      );
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.adminInvitation.deleteMany).toHaveBeenLastCalledWith({
        where: { id: 'inv-1', tokenHash: hashAuthToken(token) },
      });
    });

    it('refuses (generic error) when the role was granted by an inviter who lost a permission of it', async () => {
      permissions.forUser.mockResolvedValue(new Set(['admins.invite']));
      prisma.adminRole.findUnique.mockResolvedValue({
        permissions: [{ permission: 'admins.manage' }],
      });
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('takes the role-change lock before reading the role', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');
      expect(prisma.$executeRaw).toHaveBeenCalled();
    });

    it('takes the role-change lock before touching the invitation row (no deadlock with a resend)', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');
      expect(prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.adminInvitation.deleteMany.mock.invocationCallOrder[0],
      );
    });

    it('reads the inviter permissions on the transaction connection', async () => {
      await service.accept(token, 'Str0ng!Passw0rd');
      expect(permissions.forUser).toHaveBeenCalledWith('admin-1', prisma);
    });

    it('refuses (generic error) and removes the link when the inviter is gone', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ tokenHash: hashAuthToken(token), invitedById: null }),
      );
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.adminInvitation.deleteMany).toHaveBeenLastCalledWith({
        where: { id: 'inv-1', tokenHash: hashAuthToken(token) },
      });
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it.each([
      [
        'demoted to customer',
        { role: UserRole.CUSTOMER, status: UserStatus.ACTIVE },
      ],
      ['suspended', { role: UserRole.ADMIN, status: UserStatus.SUSPENDED }],
      ['deleted', { role: UserRole.ADMIN, status: UserStatus.DELETED }],
    ])(
      'refuses (generic error) and removes the link when the inviter was %s',
      async (_label, inviter) => {
        prisma.user.findUnique.mockResolvedValue({
          email: 'boss@tamiym.com',
          firstName: 'Ada',
          ...inviter,
        });
        await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
        expect(prisma.user.create).not.toHaveBeenCalled();
        expect(audit.log).not.toHaveBeenCalled();
        expect(prisma.adminInvitation.deleteMany).toHaveBeenLastCalledWith({
          where: { id: 'inv-1', tokenHash: hashAuthToken(token) },
        });
        expect(mailQueue.add).not.toHaveBeenCalled();
      },
    );

    it('gives the generic error for an unknown link, without hashing a password or writing', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(null);
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('gives the generic error for an expired link', async () => {
      prisma.adminInvitation.findUnique.mockResolvedValue(
        row({ expiresAt: new Date(Date.now() - 1) }),
      );
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('gives the generic error and creates nothing when another request consumed the link first', async () => {
      prisma.adminInvitation.deleteMany.mockResolvedValue({ count: 0 });
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('gives the same generic error (not a 409) when the address got an account meanwhile, and deletes the invitation', async () => {
      prisma.user.create.mockRejectedValue(uniqueViolation());
      await expectGeneric(service.accept(token, 'Str0ng!Passw0rd'));
      // The transaction rolled back, so the invitation is removed in a separate step.
      expect(prisma.adminInvitation.deleteMany).toHaveBeenLastCalledWith({
        where: { id: 'inv-1', tokenHash: hashAuthToken(token) },
      });
      expect(mailQueue.add).not.toHaveBeenCalled();
    });

    it('does not swallow other database failures', async () => {
      prisma.user.create.mockRejectedValue(new Error('connection lost'));
      await expect(service.accept(token, 'Str0ng!Passw0rd')).rejects.toThrow(
        'connection lost',
      );
    });
  });
});
