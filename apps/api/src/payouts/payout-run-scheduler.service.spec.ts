import { PayoutRunSchedulerService } from './payout-run-scheduler.service';
import { PayoutMode, UserRole, UserStatus } from '../generated/prisma/enums';

type Row = { id: string; role: UserRole; status: UserStatus };

/**
 * TTW-320: a deleted admin keeps `role: ADMIN` (only the status changes), so the account that
 * signs a scheduled payout run must be picked by status as well as by role.
 */
describe('PayoutRunSchedulerService: author of a scheduled run (TTW-320)', () => {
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
  function build(rows: Row[]) {
    const prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue({
          payoutMode: PayoutMode.AUTO_APPROVAL_REQUIRED,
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
      { get: jest.fn() } as never,
      { add: jest.fn() } as never,
    );
    return { service, payoutRuns };
  }

  it('signs the run with an ACTIVE admin, never a deleted or suspended one', async () => {
    const { service, payoutRuns } = build([
      deletedAdmin,
      suspendedAdmin,
      activeAdmin,
    ]);
    await service.scheduleDuePayoutRuns();
    expect(payoutRuns.createPayoutRun).toHaveBeenCalledWith(
      expect.any(Date),
      expect.any(Date),
      PayoutMode.AUTO_APPROVAL_REQUIRED,
      'active-admin',
    );
  });

  it('creates no run when no ACTIVE account can sign it, rather than using a deleted one', async () => {
    const { service, payoutRuns } = build([deletedAdmin]);
    await expect(service.scheduleDuePayoutRuns()).rejects.toThrow(
      /No user found/,
    );
    expect(payoutRuns.createPayoutRun).not.toHaveBeenCalled();
  });
});
