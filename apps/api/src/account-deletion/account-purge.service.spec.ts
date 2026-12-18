import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ErasureHook, PrivacyService } from '../privacy/privacy.service';
import { tombstoneEmailFor } from '../privacy/user-tombstone';
import { PURGE_BLOCKED } from './account-deletion.constants';
import { AccountFilesService } from './account-files.service';
import { AccountPurgeService } from './account-purge.service';

/** TTW-342: the scheduled pass on mocks; races and real erasure run in the e2e spec. */
function setup(due: { id: string; userId: string }[] = []) {
  const db = {
    accountDeletion: {
      findMany: jest.fn().mockResolvedValueOnce(due).mockResolvedValueOnce([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'd' }),
      update: jest.fn().mockResolvedValue({ deletedByUserId: 'admin' }),
      updateMany: jest.fn(),
    },
    accountSuspension: { updateMany: jest.fn() },
    user: {
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ email: 'u@example.test' }),
    },
    privacyRequest: { findFirst: jest.fn().mockResolvedValue(null) },
    order: { count: jest.fn().mockResolvedValue(0) },
    campaign: { count: jest.fn().mockResolvedValue(0) },
    payout: { count: jest.fn().mockResolvedValue(0) },
    campaignBalanceLedgerEntry: { groupBy: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn(),
  };
  // Stands for the privacy executors: runs the hook as they do, around their own writes.
  const privacy = {
    eraseDeletedAccount: jest.fn(async (_: string, hook: ErasureHook) => {
      const tx = db as unknown as Prisma.TransactionClient;
      await hook.before(tx);
      await hook.after(tx, 'avatar');
    }),
  };
  const files = { purge: jest.fn().mockResolvedValue(0) };
  const service = new AccountPurgeService(
    db as unknown as PrismaService,
    privacy as unknown as PrivacyService,
    files as unknown as AccountFilesService,
  );
  return { db, privacy, files, service };
}

const due = [{ id: 'd', userId: 'u' }];
const owed = [{ campaignId: 'c', _sum: { amount: new Prisma.Decimal(1) } }];

describe('AccountPurgeService', () => {
  it('erases a due account and closes its suspension', async () => {
    const { db, service } = setup(due);
    await expect(service.runOnce()).resolves.toMatchObject({ erased: 1 });
    expect(db.accountSuspension.updateMany).toHaveBeenCalled();
  });

  it('only marks an account that is already a tombstone', async () => {
    const { db, privacy, service } = setup(due);
    db.user.findUniqueOrThrow.mockResolvedValue({
      email: tombstoneEmailFor('u'),
    });
    await expect(service.runOnce()).resolves.toMatchObject({ erased: 1 });
    expect(privacy.eraseDeletedAccount).not.toHaveBeenCalled();
  });

  it('waits on a legal hold, open business or money owed', async () => {
    for (const block of [
      (db: ReturnType<typeof setup>['db']) =>
        db.privacyRequest.findFirst.mockResolvedValue({ id: 'r' }),
      (db: ReturnType<typeof setup>['db']) =>
        db.order.count.mockResolvedValue(1),
      (db: ReturnType<typeof setup>['db']) =>
        db.campaignBalanceLedgerEntry.groupBy.mockResolvedValue(owed),
    ]) {
      const { db, privacy, service } = setup(due);
      block(db);
      await expect(service.runOnce()).resolves.toMatchObject({ blocked: 1 });
      expect(privacy.eraseDeletedAccount).not.toHaveBeenCalled();
    }
  });

  it('gives up quietly when the account was restored while it waited', async () => {
    const { db, service } = setup(due);
    db.accountDeletion.findFirst.mockResolvedValue(null);
    await expect(service.runOnce()).resolves.toMatchObject({
      blocked: 1,
      failed: 0,
    });
  });

  it('records a failure when money appears under the lock', async () => {
    const { db, service } = setup(due);
    db.campaignBalanceLedgerEntry.groupBy
      .mockResolvedValueOnce([])
      .mockResolvedValue(owed);
    await expect(service.runOnce()).resolves.toMatchObject({ failed: 1 });
    expect(db.accountDeletion.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastErrorCode: PURGE_BLOCKED.ERASURE_FAILED,
        }) as unknown,
      }),
    );
  });

  it('marks files done only when none is left', async () => {
    const { db, files, service } = setup();
    db.accountDeletion.findMany.mockReset();
    db.accountDeletion.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'a', userId: 'u', pendingAvatarKey: null },
        { id: 'b', userId: 'v', pendingAvatarKey: 'k' },
      ]);
    files.purge
      .mockResolvedValueOnce(0)
      .mockRejectedValueOnce(new Error('database'));

    await expect(
      service.runOnce(new Date(), { batchSize: 2 }),
    ).resolves.toEqual({ erased: 0, blocked: 0, filesPurged: 1, failed: 1 });
    expect(db.accountDeletion.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastErrorCode: PURGE_BLOCKED.FILE_DELETE_FAILED,
        }) as unknown,
      }),
    );
  });

  it('never lets a failed daily run escape the scheduler', async () => {
    const { service } = setup();
    jest.spyOn(service, 'runOnce').mockRejectedValue(new Error('down'));
    await expect(service.runDaily()).resolves.toBeUndefined();
  });
});
