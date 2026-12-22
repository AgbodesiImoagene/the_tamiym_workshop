import { splitRefundReason } from './refund-reason-text';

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
