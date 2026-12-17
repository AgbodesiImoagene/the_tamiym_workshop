import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AdminPermissionsService } from '../auth/admin-permissions.service';
import { CampaignsService } from '../fundraising/campaigns.service';
import { Prisma } from '../generated/prisma/client';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AdminUserSuspensionController } from './admin-user-suspension.controller';
import { AdminUserSuspensionService } from './admin-user-suspension.service';

/**
 * TTW-111: the service's rules on mocks. The database behaviour (locks, races, ledger) is
 * covered by `test/admin-user-suspension.e2e-spec.ts`.
 */
const admin = { id: 'admin', role: UserRole.ADMIN };
const account = { id: 'org', role: 'ORGANIZER', status: 'ACTIVE' };
const suspendedAccount = { ...account, status: 'SUSPENDED' };
const dto = { reason: 'Payment complaints.', orderPolicy: 'FREEZE' as const };
const lift = { reason: 'Complaints closed.' };

const order = {
  id: 'order-1',
  userId: 'buyer',
  status: 'PAID',
  totalAmount: new Prisma.Decimal(15000),
};
const payout = (id: string, status: string, manual = false) => ({
  id,
  status,
  amount: new Prisma.Decimal(1000),
  campaign: { title: 'Drive' },
  isManualAdjustment: manual,
  payoutRunId: manual ? null : 'run-1',
});

function build() {
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([account]),
    user: {
      findUnique: jest.fn().mockResolvedValue(account),
      update: jest.fn(),
    },
    accountSuspension: {
      create: jest.fn().mockResolvedValue({ id: 's1' }),
      update: jest.fn(),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    accountSuspensionItem: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    authToken: { deleteMany: jest.fn() },
    authSession: { updateMany: jest.fn() },
    campaign: {
      findMany: jest.fn().mockResolvedValue([]),
      updateManyAndReturn: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    payout: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    payoutRun: {
      findUnique: jest.fn().mockResolvedValue({ status: 'DRAFT' }),
      update: jest.fn(),
    },
    order: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        userId: 'buyer',
        campaign: { organizerId: 'org' },
      }),
      count: jest.fn().mockResolvedValue(0),
    },
    campaignBalanceLedgerEntry: { groupBy: jest.fn().mockResolvedValue([]) },
  };
  prisma.$transaction.mockImplementation(
    (run: (tx: unknown) => Promise<unknown>) => run(prisma),
  );
  const audit = { logStrict: jest.fn() };
  const permissions = {
    forUser: jest.fn().mockResolvedValue(new Set(['campaigns.review'])),
  };
  const campaigns = { resumeForAdmin: jest.fn() };
  const service = new AdminUserSuspensionService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    permissions as unknown as AdminPermissionsService,
    campaigns as unknown as CampaignsService,
  );
  return { prisma, audit, permissions, campaigns, service };
}

describe('AdminUserSuspensionService', () => {
  it.each([
    ['an unknown id', null],
    ['an admin', { ...account, role: 'ADMIN' }],
    ['a deleted account', { ...account, status: 'DELETED' }],
  ])('treats %s as not found', async (_name, found) => {
    const { service, prisma } = build();
    prisma.user.findUnique.mockResolvedValue(found);
    prisma.$queryRaw.mockResolvedValue(found ? [found] : []);

    await expect(service.overview('org')).rejects.toThrow(NotFoundException);
    await expect(service.suspend(admin, 'org', dto)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('never suspends the acting account, nor twice', async () => {
    const { service, prisma } = build();
    await expect(
      service.suspend({ ...admin, id: 'org' }, 'org', dto),
    ).rejects.toThrow(BadRequestException);
    prisma.$queryRaw.mockResolvedValue([suspendedAccount]);
    await expect(service.suspend(admin, 'org', dto)).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('pauses campaigns, cancels unsent run lines and records what it froze', async () => {
    const { service, prisma, audit } = build();
    prisma.campaign.updateManyAndReturn.mockResolvedValue([{ id: 'c1' }]);
    prisma.payout.findMany.mockResolvedValueOnce([
      payout('line', 'QUEUED'),
      payout('manual', 'PENDING_APPROVAL', true),
    ]);
    prisma.order.findMany.mockResolvedValue([order]);

    await service.suspend(admin, 'org', dto);

    expect(prisma.payout.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['line'] } } }),
    );
    expect(prisma.payoutRun.update).toHaveBeenCalledWith({
      where: { id: 'run-1' },
      data: { status: 'CANCELLED' },
    });
    expect(prisma.authSession.updateMany).toHaveBeenCalled();
    const [{ data }] = prisma.accountSuspensionItem.createMany.mock
      .calls[0] as [{ data: { kind: string; targetId: string }[] }];
    expect(data.map((item) => `${item.kind}:${item.targetId}`)).toEqual([
      'CAMPAIGN:c1',
      'PAYOUT:line',
      'PAYOUT:manual',
      'ORDER:order-1',
    ]);
    expect(audit.logStrict).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: 'admin.user.suspended' }),
      prisma,
    );
  });

  it.each([
    ['closes an executing run as completed', 'EXECUTING', 0, 'COMPLETED'],
    ['leaves a finished run alone', 'COMPLETED', 0, null],
    ['leaves a run with other lines open', 'APPROVED', 1, null],
  ])('%s', async (_name, status, open, expected) => {
    const { service, prisma } = build();
    prisma.payout.findMany.mockResolvedValueOnce([payout('line', 'DRAFT')]);
    prisma.payoutRun.findUnique.mockResolvedValue({ status });
    prisma.payout.count.mockResolvedValue(open);

    await service.suspend(admin, 'org', { ...dto, orderPolicy: 'DELIVER' });

    if (expected) {
      expect(prisma.payoutRun.update).toHaveBeenCalledWith({
        where: { id: 'run-1' },
        data: { status: expected },
      });
    } else {
      expect(prisma.payoutRun.update).not.toHaveBeenCalled();
    }
  });

  it('reports what is in progress and what is still frozen', async () => {
    const { service, prisma } = build();
    prisma.accountSuspension.findUnique.mockResolvedValue({
      id: 's1',
      orderPolicy: 'FREEZE',
    });
    prisma.accountSuspension.findFirst.mockResolvedValue({ id: 's1' });
    prisma.accountSuspensionItem.findMany.mockResolvedValue([
      { kind: 'PAYOUT', targetId: 'gone', suspensionId: 's1' },
      { kind: 'CAMPAIGN', targetId: 'c1', suspensionId: 's1' },
    ]);
    prisma.payout.findMany
      .mockResolvedValueOnce([
        payout('a', 'QUEUED'),
        payout('b', 'PENDING_APPROVAL'),
        payout('c', 'INITIATED'),
      ])
      .mockResolvedValueOnce([payout('gone', 'CANCELLED')]);
    prisma.order.findMany.mockResolvedValue([order]);
    prisma.campaign.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: 'c1', endDate: new Date(Date.now() + 60_000) },
      { id: 'c2', endDate: null },
    ]);

    const result = await service.overview('org');

    expect(result.payouts.map((p) => p.state)).toEqual([
      'NOT_SENT',
      'AWAITING_APPROVAL',
      'SENT',
    ]);
    expect(result.frozen.payouts.map((p) => p.state)).toEqual(['NOT_SENT']);
    expect(result.frozen.campaigns.map((c) => c.resumable)).toEqual([
      true,
      false,
    ]);
    expect(result.frozen.orders).toEqual([
      expect.objectContaining({
        relation: 'CAMPAIGN',
        totalAmount: '15000.00',
      }),
    ]);
  });

  it('lifts a suspension, recording orders paid meanwhile', async () => {
    const { service, prisma } = build();
    prisma.$queryRaw.mockResolvedValue([suspendedAccount]);
    prisma.accountSuspension.findUnique.mockResolvedValueOnce({
      id: 's1',
      orderPolicy: 'FREEZE',
    });
    prisma.order.findMany.mockResolvedValue([order]);

    const result = await service.reinstate(admin, 'org', lift);

    expect(result.resumed).toEqual([]);
    expect(prisma.accountSuspensionItem.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(prisma.accountSuspension.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 's1' } }),
    );
  });

  it('refuses to lift what is not suspended, or to release while it is', async () => {
    const { service, prisma } = build();
    await expect(service.reinstate(admin, 'org', lift)).rejects.toThrow(
      ConflictException,
    );
    prisma.user.findUnique.mockResolvedValue(suspendedAccount);
    await expect(service.release(admin, 'org', {})).rejects.toThrow(
      ConflictException,
    );
  });

  it('needs campaigns.review to restart a campaign', async () => {
    const { service, permissions, prisma } = build();
    permissions.forUser.mockResolvedValue(new Set(['users.manage']));
    await expect(
      service.release(admin, 'org', { campaignIds: ['c1'] }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.accountSuspensionItem.updateMany).not.toHaveBeenCalled();
  });

  it('restarts only what is listed, and says why the rest was not', async () => {
    const { service, prisma, campaigns, audit } = build();
    prisma.accountSuspensionItem.findMany.mockResolvedValueOnce([
      { kind: 'ORDER', targetId: 'free' },
      { kind: 'ORDER', targetId: 'held' },
      { kind: 'CAMPAIGN', targetId: 'ok' },
      { kind: 'CAMPAIGN', targetId: 'refused' },
    ]);
    prisma.accountSuspension.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'other' });
    campaigns.resumeForAdmin
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new BadRequestException('Not ready'));

    const result = await service.release(admin, 'org', {
      orderIds: ['free', 'held', 'stranger'],
      campaignIds: ['ok', 'refused', 'unlisted'],
    });

    expect(result.resumed).toEqual(['ok']);
    expect(result.failed.map((item) => item.id)).toEqual([
      'held',
      'stranger',
      'refused',
      'unlisted',
    ]);
    expect(audit.logStrict).toHaveBeenCalledTimes(2);
  });

  it('does not hide an unexpected failure, and records nothing already released', async () => {
    const { service, prisma, campaigns, audit } = build();
    prisma.accountSuspensionItem.findMany.mockResolvedValueOnce([
      { kind: 'ORDER', targetId: 'free' },
      { kind: 'CAMPAIGN', targetId: 'boom' },
    ]);
    prisma.accountSuspensionItem.updateMany.mockResolvedValue({ count: 0 });
    prisma.order.findUnique.mockResolvedValue(null);
    campaigns.resumeForAdmin.mockRejectedValue(new Error('database down'));

    await expect(
      service.release(admin, 'org', {
        orderIds: ['free'],
        campaignIds: ['boom'],
      }),
    ).rejects.toThrow('database down');
    expect(audit.logStrict).not.toHaveBeenCalled();
  });
});

describe('AdminUserSuspensionController', () => {
  it('passes each route to the service with the acting admin', () => {
    const service = {
      overview: jest.fn(),
      suspend: jest.fn(),
      reinstate: jest.fn(),
      release: jest.fn(),
    };
    const controller = new AdminUserSuspensionController(
      service as unknown as AdminUserSuspensionService,
    );

    void controller.overview('u');
    void controller.suspend('u', dto, admin as never);
    void controller.reinstate('u', lift, admin as never);
    void controller.release('u', {}, admin as never);

    expect(service.overview).toHaveBeenCalledWith('u');
    expect(service.suspend).toHaveBeenCalledWith(admin, 'u', dto);
    expect(service.reinstate).toHaveBeenCalledWith(admin, 'u', lift);
    expect(service.release).toHaveBeenCalledWith(admin, 'u', {});
  });
});
