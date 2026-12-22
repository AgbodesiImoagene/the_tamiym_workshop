import { RefundStatus } from '../generated/prisma/enums';
import {
  REFUND_STUCK_AFTER_HOURS_DEFAULT,
  isRefundStuck,
  refundStuckAfterMs,
  stuckRefundWhere,
  refundStuckAlertEmails,
} from './refund-stuck';

/** TTW-370: the one rule that says a refund is stuck. */
describe('refund stuck rule', () => {
  const HOUR = 60 * 60 * 1000;
  const now = new Date('2026-12-22T12:00:00.000Z');
  const after = 24 * HOUR;
  const ago = (ms: number) => new Date(now.getTime() - ms);

  describe('refundStuckAfterMs', () => {
    it('defaults to 24 hours', () => {
      expect(REFUND_STUCK_AFTER_HOURS_DEFAULT).toBe(24);
      expect(refundStuckAfterMs(undefined)).toBe(24 * HOUR);
      expect(refundStuckAfterMs('')).toBe(24 * HOUR);
    });

    it('reads a positive number of hours up to a year, decimals included', () => {
      expect(refundStuckAfterMs('8760')).toBe(8760 * HOUR);
      expect(refundStuckAfterMs('48')).toBe(48 * HOUR);
      expect(refundStuckAfterMs(' 0.5 ')).toBe(0.5 * HOUR);
      expect(refundStuckAfterMs(6)).toBe(6 * HOUR);
    });

    it('falls back to the default on anything unusable, or longer than a year', () => {
      for (const raw of [
        'abc',
        '0',
        '-3',
        'NaN',
        'Infinity',
        '1e999',
        '1e10',
        '8761',
        null,
      ]) {
        expect(refundStuckAfterMs(raw as never)).toBe(24 * HOUR);
      }
    });
  });

  describe('isRefundStuck', () => {
    it.each([RefundStatus.INITIATED, RefundStatus.PROCESSING])(
      '%s is stuck only after the delay',
      (status) => {
        expect(
          isRefundStuck({ status, createdAt: ago(after + 1) }, now, after),
        ).toBe(true);
        expect(
          isRefundStuck({ status, createdAt: ago(after) }, now, after),
        ).toBe(false);
        expect(
          isRefundStuck({ status, createdAt: ago(after - 1) }, now, after),
        ).toBe(false);
        expect(isRefundStuck({ status, createdAt: ago(0) }, now, after)).toBe(
          false,
        );
      },
    );

    it('NEEDS_ATTENTION is stuck at any age', () => {
      const status = RefundStatus.NEEDS_ATTENTION;
      expect(isRefundStuck({ status, createdAt: ago(0) }, now, after)).toBe(
        true,
      );
      expect(
        isRefundStuck({ status, createdAt: ago(100 * after) }, now, after),
      ).toBe(true);
    });

    it('a settled or failed refund is never stuck, however old', () => {
      for (const status of [RefundStatus.SUCCEEDED, RefundStatus.FAILED]) {
        expect(
          isRefundStuck({ status, createdAt: ago(1000 * after) }, now, after),
        ).toBe(false);
      }
    });
  });

  describe('stuckRefundWhere', () => {
    it('says the same thing as the boolean, as a database filter', () => {
      expect(stuckRefundWhere(now, after)).toEqual({
        OR: [
          { status: RefundStatus.NEEDS_ATTENTION },
          {
            status: { in: [RefundStatus.INITIATED, RefundStatus.PROCESSING] },
            createdAt: { lt: new Date(now.getTime() - after) },
          },
        ],
      });
    });
  });

  describe('refundStuckAlertEmails', () => {
    it('reads a list separated by commas, semicolons or spaces, lower-cased and without duplicates', () => {
      expect(
        refundStuckAlertEmails(
          ' Ops@Example.com, ops@example.com;ceo@example.com  boss@example.com ',
        ),
      ).toEqual(['ops@example.com', 'ceo@example.com', 'boss@example.com']);
    });

    it('drops what is not an email, and anything that is not text', () => {
      expect(
        refundStuckAlertEmails(
          'not-an-email, a@b, @x.com, ok@example.com, x@@y.com',
        ),
      ).toEqual(['ok@example.com']);
      for (const raw of [undefined, null, '', '   ', 42, {}, ['a@b.com']]) {
        expect(refundStuckAlertEmails(raw)).toEqual([]);
      }
    });

    it('keeps at most 20 addresses', () => {
      const many = Array.from(
        { length: 30 },
        (_, i) => `a${i}@example.com`,
      ).join(',');
      expect(refundStuckAlertEmails(many)).toHaveLength(20);
    });
  });
});
