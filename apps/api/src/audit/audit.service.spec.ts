import { AuditAction, AuditOutcome } from '../generated/prisma/enums';
import { AuditService } from './audit.service';
import { runWithRequestContext } from '../request-context/request-context.store';

describe('AuditService', () => {
  const prisma = {
    auditLog: {
      create: jest.fn().mockResolvedValue({}),
    },
  };

  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuditService(prisma as never);
  });

  it('should merge request context into the audit row', async () => {
    await runWithRequestContext(
      {
        requestId: 'req-1',
        actorUserId: 'user-1',
        actorRole: 'ADMIN',
        ipAddress: '127.0.0.1',
        userAgent: 'jest',
        source: 'ADMIN_API',
      },
      () =>
        service.log({
          eventName: 'admin.test.updated',
          action: AuditAction.UPDATE,
          entityType: 'Thing',
          entityId: 'thing-1',
        }),
    );

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        requestId: 'req-1',
        actorUserId: 'user-1',
        actorRole: 'ADMIN',
        ipAddress: '127.0.0.1',
        userAgent: 'jest',
        source: 'ADMIN_API',
      }),
    });
  });

  it('should redact sensitive nested fields', async () => {
    await service.log({
      eventName: 'auth.password.changed',
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: 'user-1',
      outcome: AuditOutcome.SUCCESS,
      after: {
        password: 'secret',
        profile: {
          refreshToken: 'token-value',
        },
      },
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        after: {
          password: '[REDACTED]',
          profile: {
            refreshToken: '[REDACTED]',
          },
        },
      }),
    });
  });

  describe('logStrict (TTW-331)', () => {
    const input = {
      eventName: 'catalog.test.set',
      action: AuditAction.UPDATE,
      entityType: 'Thing',
      entityId: 'thing-1',
    };

    it('writes the entry with the transaction client, not the plain client', async () => {
      const tx = { auditLog: { create: jest.fn().mockResolvedValue({}) } };
      await service.logStrict(input, tx as never);
      expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('throws when the write fails, so the surrounding transaction rolls back', async () => {
      const tx = {
        auditLog: { create: jest.fn().mockRejectedValue(new Error('db down')) },
      };
      await expect(service.logStrict(input, tx as never)).rejects.toThrow(
        'db down',
      );
    });

    it('refuses the plain client: an entry must belong to the change', async () => {
      const plain = {
        $transaction: jest.fn(),
        auditLog: { create: jest.fn() },
      };
      await expect(service.logStrict(input, plain as never)).rejects.toThrow(
        /transaction/i,
      );
      expect(plain.auditLog.create).not.toHaveBeenCalled();
    });

    it('still redacts secrets', async () => {
      const tx = { auditLog: { create: jest.fn().mockResolvedValue({}) } };
      await service.logStrict(
        { ...input, after: { password: 'x', amount: '1.00' } },
        tx as never,
      );
      expect(tx.auditLog.create.mock.calls[0][0].data.after).toEqual({
        password: '[REDACTED]',
        amount: '1.00',
      });
    });
  });
});
