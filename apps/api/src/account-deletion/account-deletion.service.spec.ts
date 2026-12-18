import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { UserRole, UserStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { tombstoneEmailFor } from '../privacy/user-tombstone';
import { AccountDeletionService } from './account-deletion.service';

/** TTW-342: the rules on mocks; the same paths run on a real database in the e2e spec. */
const actor = { id: 'admin', role: UserRole.ADMIN };
const account = {
  id: 'u',
  email: 'u@example.test',
  role: UserRole.CUSTOMER as UserRole,
  status: UserStatus.ACTIVE as UserStatus,
};
const reason = 'A long enough reason.';

function setup() {
  const db = {
    $queryRaw: jest.fn().mockResolvedValue([account]),
    accountDeletion: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    privacyRequest: { findFirst: jest.fn().mockResolvedValue(null) },
    order: { count: jest.fn().mockResolvedValue(0) },
    accountSuspensionItem: { findMany: jest.fn().mockResolvedValue([]) },
    campaign: { count: jest.fn().mockResolvedValue(0) },
    payout: { count: jest.fn().mockResolvedValue(0) },
    campaignBalanceLedgerEntry: { groupBy: jest.fn().mockResolvedValue([]) },
    user: { update: jest.fn() },
    authToken: { deleteMany: jest.fn() },
    authSession: { updateMany: jest.fn() },
  };
  const prisma = {
    ...db,
    $transaction: (run: (tx: typeof db) => unknown) => run(db),
  };
  const audit = { logStrict: jest.fn() };
  const service = new AccountDeletionService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
  );
  return { db, audit, service };
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const response = (error as BadRequestException).getResponse();
    return (
      (response as { code?: string; statusCode?: number }).code ?? response
    );
  }
  throw new Error('expected a refusal');
}

describe('AccountDeletionService.remove', () => {
  it('closes the account for 90 days, revokes access and audits without personal data', async () => {
    const { db, audit, service } = setup();
    const result = await service.remove(actor, 'u', reason);

    const days =
      (result.purgeAfter.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(Math.round(days)).toBe(90);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: 'u' },
      data: { status: UserStatus.DELETED },
    });
    expect(db.authToken.deleteMany).toHaveBeenCalled();
    expect(db.authSession.updateMany).toHaveBeenCalled();
    expect(JSON.stringify(audit.logStrict.mock.calls)).not.toContain(
      account.email,
    );
  });

  it('refuses yourself, an admin and an unknown id', async () => {
    const { db, service } = setup();
    await expect(service.remove(actor, actor.id, reason)).rejects.toThrow(
      'your own account',
    );
    db.$queryRaw.mockResolvedValueOnce([{ ...account, role: UserRole.ADMIN }]);
    await expect(service.remove(actor, 'u', reason)).rejects.toThrow(
      'User not found',
    );
    db.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.remove(actor, 'u', reason)).rejects.toThrow(
      'User not found',
    );
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('tells an account already deleted from an erased one', async () => {
    const { db, service } = setup();
    db.$queryRaw.mockResolvedValue([
      { ...account, status: UserStatus.DELETED },
    ]);
    db.accountDeletion.findUnique.mockResolvedValueOnce({ id: 'd' });
    expect(await codeOf(service.remove(actor, 'u', reason))).toBe(
      'ACCOUNT_ALREADY_DELETED',
    );
    await expect(service.remove(actor, 'u', reason)).rejects.toThrow(
      'User not found',
    );
  });

  it('refuses while an erasure request or any business is open', async () => {
    const { db, service } = setup();
    db.privacyRequest.findFirst.mockResolvedValueOnce({ id: 'r' });
    expect(await codeOf(service.remove(actor, 'u', reason))).toBe(
      'ACCOUNT_ERASURE_PENDING',
    );

    db.order.count.mockResolvedValue(1);
    db.campaign.count.mockResolvedValue(2);
    db.payout.count.mockResolvedValue(3);
    db.campaignBalanceLedgerEntry.groupBy.mockResolvedValue([
      { campaignId: 'c', _sum: { amount: new Prisma.Decimal(5) } },
    ]);
    db.accountSuspensionItem.findMany.mockResolvedValue([{ targetId: 'o' }]);
    await expect(service.remove(actor, 'u', reason)).rejects.toThrow(
      'Open orders: 1. Open campaigns: 2. Unfinished payouts: 3. Unpaid orders on their campaigns: 1. Orders held by a suspension, to release first: 1. Campaign money still owed: NGN 5.00.',
    );
    expect(db.accountDeletion.create).not.toHaveBeenCalled();
  });
});

describe('AccountDeletionService.restore', () => {
  const deletion = {
    id: 'd',
    erasedAt: null as Date | null,
    purgeAfter: new Date(Date.now() + 60_000),
    previousStatus: UserStatus.SUSPENDED,
  };

  it('gives the previous status back and keeps sessions revoked', async () => {
    const { db, service } = setup();
    db.accountDeletion.findUnique.mockResolvedValueOnce(deletion);
    await expect(service.restore(actor, 'u')).resolves.toEqual({
      restored: true,
      status: UserStatus.SUSPENDED,
    });
    expect(db.authSession.updateMany).toHaveBeenCalled();
    expect(db.accountDeletion.update).toHaveBeenCalled();
  });

  it.each([
    ['ACCOUNT_ERASED', { erasedAt: new Date() }, account.email],
    ['ACCOUNT_ERASED', {}, tombstoneEmailFor('u')],
  ])('refuses with %s', async (code, change, email) => {
    const { db, service } = setup();
    db.$queryRaw.mockResolvedValue([{ ...account, email }]);
    db.accountDeletion.findUnique.mockResolvedValue({
      ...deletion,
      ...change,
    });
    expect(await codeOf(service.restore(actor, 'u'))).toBe(code);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('still restores after the 90 days while the erasure has not started', async () => {
    const { db, service } = setup();
    db.accountDeletion.findUnique.mockResolvedValueOnce({
      ...deletion,
      purgeAfter: new Date(0),
    });
    await expect(service.restore(actor, 'u')).resolves.toMatchObject({
      restored: true,
    });
  });

  it('is a 404 when there is nothing to restore', async () => {
    const { service } = setup();
    await expect(service.restore(actor, 'u')).rejects.toThrow(
      'No deleted account to restore',
    );
  });
});

describe('AccountDeletionService.listDeleted', () => {
  it('pages the accounts, with what is restorable and blocked', async () => {
    const { db, service } = setup();
    db.accountDeletion.findMany.mockResolvedValue([
      {
        previousStatus: UserStatus.ACTIVE,
        deletedAt: new Date(0),
        purgeAfter: new Date(0),
        lastErrorCode: 'LEGAL_HOLD',
        user: { id: 'u', email: account.email },
      },
    ]);
    db.accountDeletion.count.mockResolvedValue(21);

    const page = await service.listDeleted({ q: ' u@ ', page: 2 });
    expect(page).toMatchObject({ total: 21, page: 2, totalPages: 3 });
    expect(page.items[0]).toMatchObject({
      id: 'u',
      restorable: true,
      blockedReason: 'LEGAL_HOLD',
    });
    await expect(service.listDeleted({})).resolves.toMatchObject({ page: 1 });
  });
});
