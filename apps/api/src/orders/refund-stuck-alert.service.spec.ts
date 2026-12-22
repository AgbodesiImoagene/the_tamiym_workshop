import { RefundStuckAlertService } from './refund-stuck-alert.service';
import { RefundStatus } from '../generated/prisma/enums';
import { ADMIN_NOTIF_REFUND_STUCK } from '../admin-notifications/admin-notification-events';
import { ADMIN_NOTIFICATION_DEFAULTS } from '../admin-notifications/admin-notification-defaults';
import Handlebars from 'handlebars';

/** TTW-370: one alert per stuck refund, decided by a unique row, and never a write to a refund. */
describe('RefundStuckAlertService', () => {
  const HOUR = 60 * 60 * 1000;
  const now = new Date('2026-12-22T12:00:00.000Z');
  const stuck = (id: string, status: RefundStatus, hoursOld: number) => ({
    id,
    orderId: `order-${id}`,
    status,
    createdAt: new Date(now.getTime() - hoursOld * HOUR),
  });

  const adminNotificationRoute = { count: jest.fn() };
  const refund = {
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  };
  const refundStuckAlert = { create: jest.fn(), delete: jest.fn() };
  const adminNotify = { emit: jest.fn(), emitToEmails: jest.fn() };
  const observability = {
    startSpan: jest.fn((_n: string, _a: unknown, fn: () => unknown) => fn()),
    recordRefundSettlement: jest.fn(),
  };
  const config = { get: jest.fn() };
  const service = new RefundStuckAlertService(
    { refund, refundStuckAlert, adminNotificationRoute } as never,
    adminNotify as never,
    observability as never,
    config as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    observability.startSpan.mockImplementation((_n, _a, fn) => fn());
    refund.findMany.mockResolvedValue([]);
    adminNotificationRoute.count.mockResolvedValue(1);
    refundStuckAlert.create.mockResolvedValue({});
    refundStuckAlert.delete.mockResolvedValue({});
    adminNotify.emit.mockResolvedValue(undefined);
    adminNotify.emitToEmails.mockResolvedValue(undefined);
    config.get.mockReturnValue(undefined);
  });

  it('asks only for stuck refunds with no alert yet, oldest first, 100 at most', async () => {
    await service.alertStuckRefunds(now);
    const args = refund.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      AND: [
        {
          OR: [
            { status: RefundStatus.NEEDS_ATTENTION },
            {
              status: { in: [RefundStatus.INITIATED, RefundStatus.PROCESSING] },
              createdAt: { lt: new Date(now.getTime() - 24 * HOUR) },
            },
          ],
        },
        { stuckAlert: { is: null } },
      ],
    });
    expect(args.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
    expect(args.take).toBe(100);
  });

  it('does nothing, and keeps the refunds for later, while no route listens to the event', async () => {
    adminNotificationRoute.count.mockResolvedValue(0);
    refund.findMany.mockResolvedValue([
      stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
    ]);
    const result = await service.alertStuckRefunds(now);
    expect(result).toEqual({ alerted: 0, skipped: 0, failed: 0 });
    expect(adminNotificationRoute.count).toHaveBeenCalledWith({
      where: { eventKey: ADMIN_NOTIF_REFUND_STUCK, enabled: true },
    });
    expect(refundStuckAlert.create).not.toHaveBeenCalled();
    expect(adminNotify.emit).not.toHaveBeenCalled();
    expect(refund.findMany).not.toHaveBeenCalled();
  });

  describe('addresses from REFUND_STUCK_ALERT_EMAILS', () => {
    const withEmails = (value: string) =>
      config.get.mockImplementation((key: string) =>
        key === 'REFUND_STUCK_ALERT_EMAILS' ? value : undefined,
      );

    it('alerts those addresses even when no route exists', async () => {
      adminNotificationRoute.count.mockResolvedValue(0);
      withEmails('Ops@example.com, bad, ceo@example.com');
      refund.findMany.mockResolvedValue([
        stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
      ]);
      const result = await service.alertStuckRefunds(now);
      expect(result).toEqual({ alerted: 1, skipped: 0, failed: 0 });
      expect(adminNotify.emitToEmails).toHaveBeenCalledWith(
        ADMIN_NOTIF_REFUND_STUCK,
        expect.objectContaining({ orderId: 'order-r1', refundId: 'r1' }),
        ['ops@example.com', 'ceo@example.com'],
      );
    });

    it('also sends through the routes, when there are some', async () => {
      withEmails('ops@example.com');
      refund.findMany.mockResolvedValue([
        stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
      ]);
      await service.alertStuckRefunds(now);
      expect(adminNotify.emit).toHaveBeenCalledTimes(1);
      expect(adminNotify.emitToEmails).toHaveBeenCalledTimes(1);
    });

    it('a list with no valid address counts as none: nothing is marked', async () => {
      adminNotificationRoute.count.mockResolvedValue(0);
      withEmails('nope, also-nope');
      refund.findMany.mockResolvedValue([
        stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
      ]);
      expect(await service.alertStuckRefunds(now)).toEqual({
        alerted: 0,
        skipped: 0,
        failed: 0,
      });
      expect(refundStuckAlert.create).not.toHaveBeenCalled();
    });

    it('a failed send to the addresses gives the row back, like a failed route send', async () => {
      withEmails('ops@example.com');
      adminNotify.emitToEmails.mockRejectedValue(new Error('mail down'));
      refund.findMany.mockResolvedValue([
        stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
      ]);
      const result = await service.alertStuckRefunds(now);
      expect(result.failed).toBe(1);
      expect(refundStuckAlert.delete).toHaveBeenCalledWith({
        where: { refundId: 'r1' },
      });
    });
  });

  it('uses the delay of the setting', async () => {
    config.get.mockReturnValue('48');
    await service.alertStuckRefunds(now);
    expect(
      refund.findMany.mock.calls[0][0].where.AND[0].OR[1].createdAt,
    ).toEqual({
      lt: new Date(now.getTime() - 48 * HOUR),
    });
  });

  it('writes the unique row first, then alerts with ids, status and age only', async () => {
    refund.findMany.mockResolvedValue([
      stuck('r1', RefundStatus.PROCESSING, 30),
    ]);
    const result = await service.alertStuckRefunds(now);

    expect(result).toEqual({ alerted: 1, skipped: 0, failed: 0 });
    expect(refundStuckAlert.create).toHaveBeenCalledWith({
      data: { refundId: 'r1' },
    });
    expect(adminNotify.emit).toHaveBeenCalledWith(ADMIN_NOTIF_REFUND_STUCK, {
      orderId: 'order-r1',
      refundId: 'r1',
      status: 'PROCESSING',
      hoursOpen: 30,
    });
    expect(refundStuckAlert.create.mock.invocationCallOrder[0]).toBeLessThan(
      adminNotify.emit.mock.invocationCallOrder[0],
    );
    expect(observability.recordRefundSettlement).toHaveBeenCalledWith(
      'stuck_alerted',
    );
  });

  it('does not alert when another run or process already holds the row', async () => {
    refund.findMany.mockResolvedValue([
      stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
    ]);
    refundStuckAlert.create.mockRejectedValue({ code: 'P2002' });
    const result = await service.alertStuckRefunds(now);
    expect(result).toEqual({ alerted: 0, skipped: 1, failed: 0 });
    expect(adminNotify.emit).not.toHaveBeenCalled();
    expect(refundStuckAlert.delete).not.toHaveBeenCalled();
  });

  it('gives the row back when the alert cannot be sent, and goes on with the next refund', async () => {
    refund.findMany.mockResolvedValue([
      stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
      stuck('r2', RefundStatus.INITIATED, 40),
    ]);
    adminNotify.emit.mockRejectedValueOnce(new Error('mail down'));
    const result = await service.alertStuckRefunds(now);
    expect(result).toEqual({ alerted: 1, skipped: 0, failed: 1 });
    expect(refundStuckAlert.delete).toHaveBeenCalledWith({
      where: { refundId: 'r1' },
    });
    expect(adminNotify.emit).toHaveBeenCalledTimes(2);
  });

  it('an error other than a duplicate row is a failure, not a silent skip', async () => {
    refund.findMany.mockResolvedValue([
      stuck('r1', RefundStatus.NEEDS_ATTENTION, 1),
    ]);
    refundStuckAlert.create.mockRejectedValue(new Error('db down'));
    const result = await service.alertStuckRefunds(now);
    expect(result).toEqual({ alerted: 0, skipped: 0, failed: 1 });
    expect(adminNotify.emit).not.toHaveBeenCalled();
  });

  it('never writes a refund', async () => {
    refund.findMany.mockResolvedValue([
      stuck('r1', RefundStatus.PROCESSING, 30),
    ]);
    await service.alertStuckRefunds(now);
    expect(refund.update).not.toHaveBeenCalled();
    expect(refund.updateMany).not.toHaveBeenCalled();
  });

  it('the cron entry runs the job in a traced span', async () => {
    await service.runHourly();
    expect(observability.startSpan).toHaveBeenCalledWith(
      'cron.refunds.alert_stuck',
      {},
      expect.any(Function),
    );
    expect(refund.findMany).toHaveBeenCalledTimes(1);
  });

  describe('the notification text', () => {
    const defaults = ADMIN_NOTIFICATION_DEFAULTS[ADMIN_NOTIF_REFUND_STUCK];
    const ctx = {
      orderId: 'o9',
      refundId: 'r9',
      status: 'PROCESSING',
      hoursOpen: 30,
    };
    const render = (tpl: string) => Handlebars.compile(tpl)(ctx);

    it('names the order, the refund, the status and the age, and nothing about the customer', () => {
      for (const tpl of [
        defaults.subject,
        defaults.emailBody,
        defaults.smsBody,
      ]) {
        const text = render(tpl);
        expect(text).toContain('o9');
        expect(text).not.toMatch(/@|email|customer name/i);
      }
      expect(render(defaults.emailBody)).toContain('r9');
      expect(render(defaults.emailBody)).toContain('PROCESSING');
      expect(render(defaults.emailBody)).toContain('30');
    });
  });
});
