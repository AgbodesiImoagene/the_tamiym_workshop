import { RefundReasonCode as DbRefundReasonCode } from '../generated/prisma/enums';
import { refundReasonParts, splitRefundReason } from './refund-reason-text';
import { REFUND_REASON_CODES } from './resolution-policy';

/** TTW-368: `Refund.reason` holds `CODE: note`; the admin screens show the two apart. */
describe('splitRefundReason', () => {
  it('splits a known code from its note', () => {
    expect(
      splitRefundReason('DEFECT_OR_NOT_AS_DESCRIBED: Torn seam on the left'),
    ).toEqual({
      reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
      note: 'Torn seam on the left',
    });
  });

  it('keeps colons inside the note', () => {
    expect(splitRefundReason('ADMIN_GOODWILL: ref: 12:30 call')).toEqual({
      reasonCode: 'ADMIN_GOODWILL',
      note: 'ref: 12:30 call',
    });
  });

  it('gives a code alone, with no note', () => {
    expect(splitRefundReason('ADMIN_GOODWILL')).toEqual({
      reasonCode: 'ADMIN_GOODWILL',
      note: null,
    });
    expect(splitRefundReason('ADMIN_GOODWILL:   ')).toEqual({
      reasonCode: 'ADMIN_GOODWILL',
      note: null,
    });
  });

  it('keeps a text with no known code as a note, never guessing a code', () => {
    expect(splitRefundReason('Customer requested a size correction')).toEqual({
      reasonCode: null,
      note: 'Customer requested a size correction',
    });
    expect(splitRefundReason('MADE_UP_CODE: something')).toEqual({
      reasonCode: null,
      note: 'MADE_UP_CODE: something',
    });
  });

  it('does not take a code word in the middle of a text, or a longer word, for the code', () => {
    expect(splitRefundReason('Refund for ADMIN_GOODWILL: later')).toEqual({
      reasonCode: null,
      note: 'Refund for ADMIN_GOODWILL: later',
    });
    expect(splitRefundReason('ADMIN_GOODWILL_EXTRA: x')).toEqual({
      reasonCode: null,
      note: 'ADMIN_GOODWILL_EXTRA: x',
    });
  });

  it('gives nothing for a missing or blank text', () => {
    expect(splitRefundReason(null)).toEqual({ reasonCode: null, note: null });
    expect(splitRefundReason(undefined)).toEqual({
      reasonCode: null,
      note: null,
    });
    expect(splitRefundReason('   ')).toEqual({ reasonCode: null, note: null });
  });
});

/** TTW-369: the code has a column of its own; the text is only the fallback. */
describe('refundReasonParts', () => {
  it('prefers the column, and cuts the note from the text', () => {
    expect(
      refundReasonParts({
        reasonCode: 'ADMIN_GOODWILL',
        reason: 'ADMIN_GOODWILL: Kind gesture',
      }),
    ).toEqual({ reasonCode: 'ADMIN_GOODWILL', note: 'Kind gesture' });
  });

  it('trusts the column even when the text carries another code or none', () => {
    expect(
      refundReasonParts({
        reasonCode: 'ADMIN_GOODWILL',
        reason: 'DEFECT_OR_NOT_AS_DESCRIBED: Torn',
      }),
    ).toEqual({ reasonCode: 'ADMIN_GOODWILL', note: 'Torn' });
    expect(
      refundReasonParts({
        reasonCode: 'CHANGE_OF_MIND',
        reason: 'Customer changed their mind',
      }),
    ).toEqual({
      reasonCode: 'CHANGE_OF_MIND',
      note: 'Customer changed their mind',
    });
  });

  it('gives no note for a code alone', () => {
    expect(
      refundReasonParts({
        reasonCode: 'ADMIN_GOODWILL',
        reason: 'ADMIN_GOODWILL',
      }),
    ).toEqual({ reasonCode: 'ADMIN_GOODWILL', note: null });
  });

  it('falls back to the text when the column is empty (older rows)', () => {
    expect(
      refundReasonParts({ reasonCode: null, reason: 'ADMIN_GOODWILL: Old' }),
    ).toEqual({ reasonCode: 'ADMIN_GOODWILL', note: 'Old' });
    expect(refundReasonParts({ reasonCode: null, reason: null })).toEqual({
      reasonCode: null,
      note: null,
    });
  });
});

/** TTW-369: a code added to one list and not the other would fail at the database or hide a reason. */
describe('the database enum and the policy list', () => {
  it('hold exactly the same codes', () => {
    expect([...Object.values(DbRefundReasonCode)].sort()).toEqual(
      [...REFUND_REASON_CODES].sort(),
    );
  });
});
