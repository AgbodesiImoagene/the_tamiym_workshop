import { BadRequestException, ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../generated/prisma/client';
import { UserRole, UserStatus } from '../generated/prisma/enums';
import {
  AdminEmailChangeService,
  INVALID_EMAIL_CHANGE_LINK_CODE,
  maskEmail,
} from './admin-email-change.service';
import { hashAuthToken } from './auth-token.crypto';
import {
  JOB_ADMIN_EMAIL_CHANGE_EMAIL,
  JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
} from '../constants';

const actor = { id: 'u1' } as never;

describe('maskEmail', () => {
  it('keeps the first letter and the domain only', () => {
    expect(maskEmail('ada.obi@example.com')).toBe('a***@example.com');
    expect(maskEmail('nonsense')).toBe('***');
  });
});

describe('AdminEmailChangeService (TTW-351)', () => {
  let user: Record<string, unknown> | null;
  let prisma: any;
  let audit: { log: jest.Mock };
  let mfa: { verifyCurrentTotp: jest.Mock };
  let sessions: { revokeAllForUser: jest.Mock };
  let queue: { add: jest.Mock };
  let service: AdminEmailChangeService;

  beforeEach(async () => {
    user = {
      id: 'u1',
      email: 'old@example.com',
      firstName: 'Ada',
      passwordHash: await bcrypt.hash('Str0ng!Passw0rd', 4),
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    };
    const tx = {
      emailChangeRequest: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: 'req-1' }),
      },
      user: { update: jest.fn().mockResolvedValue({}) },
      authToken: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    prisma = {
      tx,
      user: {
        findUnique: jest
          .fn()
          .mockImplementation(({ where }: { where: { id?: string } }) =>
            where.id ? user : null,
          ),
      },
      emailChangeRequest: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    mfa = { verifyCurrentTotp: jest.fn().mockResolvedValue(true) };
    sessions = { revokeAllForUser: jest.fn().mockResolvedValue(1) };
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    service = new AdminEmailChangeService(
      prisma,
      audit as never,
      { get: () => undefined } as never,
      mfa as never,
      sessions as never,
      queue as never,
    );
  });

  const input = (over: Record<string, string> = {}) => ({
    newEmail: 'New@Example.com',
    currentPassword: 'Str0ng!Passw0rd',
    totp: '123456',
    ...over,
  });

  describe('request', () => {
    it('refuses a user who is not an active admin', async () => {
      user = { ...user!, role: UserRole.CUSTOMER };
      await expect(service.request(actor, input())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      user = null;
      await expect(service.request(actor, input())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('refuses a wrong password, a user with no password and a wrong code', async () => {
      await expect(
        service.request(actor, input({ currentPassword: 'nope' })),
      ).rejects.toThrow('Current password is incorrect');
      user = { ...user!, passwordHash: null };
      await expect(service.request(actor, input())).rejects.toThrow(
        'Current password is incorrect',
      );
      user = {
        ...user,
        passwordHash: await bcrypt.hash('Str0ng!Passw0rd', 4),
      };
      mfa.verifyCurrentTotp.mockResolvedValue(false);
      await expect(service.request(actor, input())).rejects.toThrow(
        'The authenticator code is incorrect',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses the current address, whatever its case', async () => {
      await expect(
        service.request(actor, input({ newEmail: 'OLD@example.com' })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a second request inside the cooldown', async () => {
      prisma.emailChangeRequest.findUnique.mockResolvedValue({
        createdAt: new Date(),
      });
      await expect(service.request(actor, input())).rejects.toMatchObject({
        status: 429,
      });
    });

    it('treats a taken address like a free one: same row, same notice, same answer, but no link mailed', async () => {
      const taken = await service.request(actor, input());
      const takenCalls = [...queue.add.mock.calls];
      queue.add.mockClear();
      prisma.user.findUnique.mockImplementation(
        ({ where }: { where: { id?: string } }) =>
          where.id ? user : { id: 'someone' },
      );
      const res = await service.request(
        actor,
        input({ newEmail: 'taken@example.com' }),
      );
      // Same shape of answer, with a real expiry in both.
      expect(Object.keys(res).sort()).toEqual(Object.keys(taken).sort());
      expect(res.message).toBe(taken.message);
      expect(res.expiresAt).toBeInstanceOf(Date);
      // The row is stored and the old address is told; the taken address gets no link.
      expect(prisma.tx.emailChangeRequest.create).toHaveBeenCalledTimes(2);
      expect(queue.add.mock.calls.map(([name]) => name)).toEqual([
        JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
      ]);
      expect(takenCalls.map(([name]) => name)).toEqual([
        JOB_ADMIN_EMAIL_CHANGE_EMAIL,
        JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
      ]);
      expect(JSON.stringify(audit.log.mock.calls)).toContain(
        'ADDRESS_UNAVAILABLE',
      );
    });

    it('answers 429, not 500, when a simultaneous request wins the unique index', async () => {
      prisma.tx.emailChangeRequest.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'x',
        }),
      );
      await expect(service.request(actor, input())).rejects.toMatchObject({
        status: 429,
      });
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('stores the digest, mails the link to the new address and a notice to the old one', async () => {
      const res = await service.request(actor, input());
      expect(res.expiresAt).toBeInstanceOf(Date);
      const created = prisma.tx.emailChangeRequest.create.mock.calls[0][0].data;
      expect(created.newEmail).toBe('new@example.com');
      expect(created.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      const [name, payload] = queue.add.mock.calls[0];
      expect(name).toBe(JOB_ADMIN_EMAIL_CHANGE_EMAIL);
      expect(payload.to).toBe('new@example.com');
      const token = new URLSearchParams(
        new URL(payload.confirmUrl).hash.slice(1),
      ).get('token') as string;
      expect(hashAuthToken(token)).toBe(created.tokenHash);
      expect(queue.add.mock.calls[1][0]).toBe(
        JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
      );
      expect(queue.add.mock.calls[1][1]).toMatchObject({
        to: 'old@example.com',
        kind: 'REQUESTED',
        newEmailMasked: 'n***@example.com',
      });
    });

    it('removes the pending row and rethrows when the link cannot be queued', async () => {
      queue.add.mockRejectedValueOnce(new Error('redis down'));
      await expect(service.request(actor, input())).rejects.toThrow(
        'redis down',
      );
      expect(prisma.emailChangeRequest.deleteMany).toHaveBeenCalledWith({
        where: { id: 'req-1' },
      });
    });

    it('still succeeds when only the old-address notice cannot be queued', async () => {
      queue.add
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('redis down'));
      await expect(service.request(actor, input())).resolves.toBeDefined();
    });
  });

  describe('pending and cancel', () => {
    it('reads only an unexpired request', async () => {
      prisma.emailChangeRequest.findFirst.mockResolvedValue({
        newEmail: 'n@example.com',
        expiresAt: new Date(),
      });
      await service.pending(actor);
      expect(prisma.emailChangeRequest.findFirst).toHaveBeenCalledWith({
        where: { userId: 'u1', expiresAt: { gt: expect.any(Date) } },
        select: { newEmail: true, expiresAt: true },
      });
    });

    it('cancels, and audits only when something was pending', async () => {
      prisma.tx.emailChangeRequest.deleteMany.mockResolvedValueOnce({
        count: 1,
      });
      await expect(service.cancel(actor)).resolves.toEqual({
        cancelled: true,
      });
      expect(audit.log).toHaveBeenCalledTimes(1);
      prisma.tx.emailChangeRequest.deleteMany.mockResolvedValueOnce({
        count: 0,
      });
      await expect(service.cancel(actor)).resolves.toEqual({
        cancelled: false,
      });
      expect(audit.log).toHaveBeenCalledTimes(1);
    });
  });

  describe('confirm', () => {
    const record = (over: Record<string, unknown> = {}) => ({
      id: 'req-1',
      userId: 'u1',
      newEmail: 'new@example.com',
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 'u1',
        email: 'old@example.com',
        firstName: 'Ada',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      },
      ...over,
    });

    async function expectInvalid(promise: Promise<unknown>) {
      await expect(promise).rejects.toMatchObject({
        response: expect.objectContaining({
          code: INVALID_EMAIL_CHANGE_LINK_CODE,
        }),
      });
    }

    it('looks the token up by digest only', async () => {
      prisma.emailChangeRequest.findUnique = jest.fn().mockResolvedValue(null);
      await expectInvalid(service.confirm('raw-token'));
      expect(prisma.emailChangeRequest.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tokenHash: hashAuthToken('raw-token') },
        }),
      );
    });

    it('refuses an expired link, a suspended admin and a user who is no longer an admin', async () => {
      for (const found of [
        record({ expiresAt: new Date(Date.now() - 1) }),
        record({ user: { ...record().user, status: UserStatus.SUSPENDED } }),
        record({ user: { ...record().user, role: UserRole.CUSTOMER } }),
      ]) {
        prisma.emailChangeRequest.findUnique = jest
          .fn()
          .mockResolvedValue(found);
        await expectInvalid(service.confirm('t'));
      }
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses when another click already consumed the link', async () => {
      prisma.emailChangeRequest.findUnique = jest
        .fn()
        .mockResolvedValue(record());
      prisma.tx.emailChangeRequest.deleteMany.mockResolvedValue({ count: 0 });
      await expectInvalid(service.confirm('t'));
      expect(prisma.tx.user.update).not.toHaveBeenCalled();
    });

    it('answers the same 400 when the address was taken meanwhile (unique violation)', async () => {
      prisma.emailChangeRequest.findUnique = jest
        .fn()
        .mockResolvedValue(record());
      prisma.tx.user.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'x',
        }),
      );
      await expectInvalid(service.confirm('t'));
    });

    it('rethrows an unexpected database error', async () => {
      prisma.emailChangeRequest.findUnique = jest
        .fn()
        .mockResolvedValue(record());
      prisma.tx.user.update.mockRejectedValue(new Error('boom'));
      await expect(service.confirm('t')).rejects.toThrow('boom');
    });

    it('changes the email, revokes every session, audits without a full address and warns the old address', async () => {
      prisma.emailChangeRequest.findUnique = jest
        .fn()
        .mockResolvedValue(record());
      prisma.tx.emailChangeRequest.deleteMany.mockResolvedValue({ count: 1 });
      await service.confirm('t');
      expect(prisma.tx.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { email: 'new@example.com', emailVerifiedAt: expect.any(Date) },
      });
      expect(sessions.revokeAllForUser).toHaveBeenCalledWith('u1', prisma.tx);
      expect(JSON.stringify(audit.log.mock.calls)).not.toContain(
        'new@example.com',
      );
      expect(queue.add).toHaveBeenCalledWith(
        JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
        expect.objectContaining({ to: 'old@example.com', kind: 'CHANGED' }),
      );
    });
  });
});
