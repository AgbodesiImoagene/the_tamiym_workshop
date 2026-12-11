import { PayoutRunSchedulerService } from './payout-run-scheduler.service';
import { PayoutMode, UserRole, UserStatus } from '../generated/prisma/enums';

type Row = { id: string; role: UserRole; status: UserStatus };

/**
 * TTW-320: a deleted admin keeps `role: ADMIN` (only the status changes), so the account that
 * signs a scheduled payout run must be picked by status as well as by role.
 */
describe('PayoutRunSchedulerService: author of a scheduled run (TTW-320, replaced by TTW-322 Q5)', () => {
  const deletedAdmin: Row = {
    id: 'deleted-admin',
    role: UserRole.ADMIN,
    status: UserStatus.DELETED,
  };
  const suspendedAdmin: Row = {
    id: 'suspended-admin',
    role: UserRole.ADMIN,
    status: UserStatus.SUSPENDED,
  };
  const activeAdmin: Row = {
    id: 'active-admin',
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
  };

  /** A `user.findFirst` that honours the role and status filters, in insertion order. */
  function build(
    rows: Row[],
    opts: { payoutMode?: PayoutMode; autoExecuteEnabled?: boolean } = {},
  ) {
    const prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue({
          payoutMode: opts.payoutMode ?? PayoutMode.AUTO_APPROVAL_REQUIRED,
          payoutCadenceDays: 7,
        }),
      },
      user: {
        findFirst: jest.fn(
          ({ where }: { where?: { role?: string; status?: string } }) =>
            Promise.resolve(
              rows.find(
                (r) =>
                  (!where?.role || r.role === where.role) &&
                  (!where?.status || r.status === where.status),
              ) ?? null,
            ),
        ),
      },
    };
    const payoutRuns = {
      previewPayoutRun: jest.fn().mockResolvedValue({ items: [{}] }),
      createPayoutRun: jest
        .fn()
        .mockResolvedValue({ id: 'run-1', payoutCount: 1 }),
      approvePayoutRun: jest.fn(),
    };
    const service = new PayoutRunSchedulerService(
      prisma as never,
      payoutRuns as never,
      {
        startSpan: (_n: string, _a: object, fn: () => Promise<unknown>) => fn(),
        recordQueueJob: jest.fn(),
      } as never,
      {
        get: jest
          .fn()
          .mockReturnValue(opts.autoExecuteEnabled ? 'true' : undefined),
      } as never,
      { add: jest.fn() } as never,
    );
    return { service, payoutRuns, prisma };
  }

  it('records no admin as requester or approver, whoever the accounts are (TTW-322 Q5)', async () => {
    const { service, payoutRuns, prisma } = build([
      deletedAdmin,
      suspendedAdmin,
      activeAdmin,
    ]);
    await service.scheduleDuePayoutRuns();
    expect(payoutRuns.createPayoutRun).toHaveBeenCalledWith(
      expect.any(Date),
      expect.any(Date),
      PayoutMode.AUTO_APPROVAL_REQUIRED,
      null,
    );
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('still creates the run when there is no account at all to sign it (TTW-322 Q5)', async () => {
    const { service, payoutRuns } = build([]);
    await service.scheduleDuePayoutRuns();
    expect(payoutRuns.createPayoutRun).toHaveBeenCalledTimes(1);
  });

  it('approves its own AUTO_EXECUTE run with no user (TTW-322 Q5)', async () => {
    const { service, payoutRuns } = build([activeAdmin], {
      payoutMode: PayoutMode.AUTO_EXECUTE,
      autoExecuteEnabled: true,
    });
    await service.scheduleDuePayoutRuns();
    expect(payoutRuns.approvePayoutRun).toHaveBeenCalledWith('run-1', null);
  });
});
