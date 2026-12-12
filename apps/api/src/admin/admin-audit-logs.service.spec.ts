import { BadRequestException } from '@nestjs/common';
import { AdminAuditLogsService } from './admin-audit-logs.service';

/**
 * TTW-334: the read side of the activity journal. The database behaviour (paging, filters, masking
 * against real rows) is covered by test/admin-activity-journal.e2e-spec.ts; these tests pin the
 * query shape and the refusals.
 */
describe('AdminAuditLogsService', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'a1',
    occurredAt: new Date('2026-12-01T10:00:00.000Z'),
    eventName: 'catalog.product_price.set',
    action: 'UPDATE',
    outcome: 'SUCCESS',
    source: 'ADMIN_API',
    entityType: 'ProductPrice',
    entityId: 'p1',
    targetType: 'Product',
    targetId: 'prod-1',
    before: { amount: '1.00', password: 'x' },
    after: { amount: '2.00', password: 'x' },
    metadata: null,
    note: 'ok Bearer abc.def',
    requestId: 'req-1',
    actor: {
      id: 'u1',
      email: 'a@example.com',
      firstName: 'Ada',
      lastName: 'L',
      role: 'ADMIN',
    },
    ...over,
  });

  function build(rows: unknown[] = []) {
    const prisma = {
      auditLog: { findMany: jest.fn().mockResolvedValue(rows) },
    };
    return { prisma, service: new AdminAuditLogsService(prisma as never) };
  }

  it('reads only the allowed families, newest first, one row more than the page', async () => {
    const { prisma, service } = build([]);
    await service.list({ limit: 10 });
    const args = prisma.auditLog.findMany.mock.calls[0][0];
    expect(args.take).toBe(11);
    expect(args.orderBy).toEqual([{ occurredAt: 'desc' }, { id: 'desc' }]);
    const families = args.where.AND[0].OR.map(
      (c: { eventName: { startsWith: string } }) => c.eventName.startsWith,
    );
    expect(families).toContain('catalog.');
    expect(families).not.toContain('auth.');
  });

  it('adds every filter it is given', async () => {
    const { prisma, service } = build([]);
    await service.list({
      family: 'catalog',
      eventName: 'catalog.product_price.set',
      entityType: 'ProductPrice',
      entityId: 'p1',
      targetType: 'Product',
      targetId: 'prod-1',
      actorUserId: 'u1',
      from: '2026-12-01',
      to: '2026-12-02',
    });
    const and = prisma.auditLog.findMany.mock.calls[0][0].where.AND;
    expect(and).toHaveLength(9);
  });

  it('masks secrets, caps the note, hides IP and device, and pages with a cursor', async () => {
    const { service } = build([row(), row({ id: 'a0' })]);
    const page = await service.list({ limit: 1 });
    expect(page.items).toHaveLength(1);
    const item = page.items[0];
    expect(item.before).toEqual({ amount: '1.00', password: '[REDACTED]' });
    expect(item.note).not.toContain('abc.def');
    expect(item.changedFields).toEqual(['amount']);
    expect(item.actor?.displayName).toBe('Ada L');
    expect(JSON.stringify(item)).not.toMatch(/ipAddress|userAgent/);
    expect(page.nextCursor).toEqual(expect.any(String));
  });

  it('uses the email when the actor has no name, and null for a deleted account', async () => {
    const { service } = build([
      row({
        actor: {
          id: 'u2',
          email: 'x@example.com',
          firstName: null,
          lastName: null,
          role: 'ADMIN',
        },
      }),
      row({ id: 'a2', actor: null }),
    ]);
    const page = await service.list({ limit: 5 });
    expect(page.items[0].actor?.displayName).toBe('x@example.com');
    expect(page.items[1].actor).toBeNull();
    expect(page.nextCursor).toBeNull();
  });

  it('replaces a field that is too large and flags it', async () => {
    const big = { blob: 'q'.repeat(25_000) };
    const { service } = build([row({ before: big, after: { blob: 'r' } })]);
    const item = (await service.list({})).items[0];
    expect(item.before).toBe('[Too large to show]');
    expect(item.truncated).toBe(true);
    expect(item.changedFields).toEqual(['blob']);
  });

  it('follows a cursor it issued', async () => {
    const first = build([row(), row({ id: 'a0' })]);
    const { nextCursor } = await first.service.list({ limit: 1 });
    const { prisma, service } = build([]);
    await service.list({ cursor: nextCursor ?? undefined });
    const and = prisma.auditLog.findMany.mock.calls[0][0].where.AND;
    expect(and[and.length - 1].OR[0].occurredAt.lt).toBeInstanceOf(Date);
  });

  it.each([
    [{ from: '2026-12-02', to: '2026-12-01' }],
    [{ eventName: 'auth.login.succeeded' }],
    [{ family: 'catalog', eventName: 'admin.role.created' }],
    [{ cursor: 'garbage' }],
    [{ cursor: Buffer.from('not-a-date|id').toString('base64url') }],
    [
      {
        cursor: Buffer.from('2026-12-01T00:00:00.000Z|').toString('base64url'),
      },
    ],
  ])('refuses %j with a 400 and reads nothing', async (query) => {
    const { prisma, service } = build([]);
    await expect(service.list(query as never)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
  });
});
