import { Prisma } from '../generated/prisma/client';
import { lockForAudit, money, snapshotChanged } from './audited-change';

describe('money', () => {
  it('prints amounts as 2-decimal strings without rounding errors', () => {
    expect(money(new Prisma.Decimal('1500.1'))).toBe('1500.10');
    expect(money(0.1)).toBe('0.10');
    expect(money('7')).toBe('7.00');
  });

  it('keeps null and undefined as null', () => {
    expect(money(null)).toBeNull();
    expect(money(undefined)).toBeNull();
  });
});

describe('snapshotChanged', () => {
  it('is false when every field is equal', () => {
    expect(
      snapshotChanged({ a: '1.00', b: null }, { a: '1.00', b: null }),
    ).toBe(false);
  });

  it('is true when a field differs, or one side is missing', () => {
    expect(snapshotChanged({ a: '1.00' }, { a: '2.00' })).toBe(true);
    expect(snapshotChanged(null, { a: '1.00' })).toBe(true);
    expect(snapshotChanged({ a: '1.00' }, null)).toBe(true);
  });

  it('treats null before and null after as no change', () => {
    expect(snapshotChanged(null, null)).toBe(false);
  });

  it('compares lists in order', () => {
    expect(snapshotChanged({ ids: ['a', 'b'] }, { ids: ['a', 'b'] })).toBe(
      false,
    );
    expect(snapshotChanged({ ids: ['a', 'b'] }, { ids: ['b', 'a'] })).toBe(
      true,
    );
  });
});

describe('lockForAudit', () => {
  it('takes a two-key advisory lock on the table and the id', async () => {
    const tx = { $executeRaw: jest.fn().mockResolvedValue(1) };
    await lockForAudit(tx as never, 'product_price', 'p1');
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = tx.$executeRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(strings.join('?')).toContain(
      'pg_advisory_xact_lock(hashtext(?), hashtext(?))',
    );
    expect(values).toEqual(['product_price', 'p1']);
  });
});
