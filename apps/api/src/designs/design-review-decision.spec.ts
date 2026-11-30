import { ModerationStatus } from '../generated/prisma/enums';
import { decisionAfterSave } from './design-review-decision';

const { APPROVED, PENDING, FLAGGED, REJECTED } = ModerationStatus;

const doc = (text: string, left = 0) => ({
  views: {
    front: { fabricJson: { objects: [{ type: 'IText', text, left }] } },
  },
});
const saved = doc('Hello');
const moved = doc('Hello', 90);
const changed = doc('Bye');

function decide(options: {
  read?: ModerationStatus;
  now?: ModerationStatus;
  underReview?: boolean;
  humanMeanwhile?: boolean;
  data?: object;
  screening?: ModerationStatus;
}) {
  const now = options.now ?? APPROVED;
  return decisionAfterSave(
    { status: options.read ?? now, humanDecisionId: 'h1' },
    {
      status: now,
      designData: saved,
      underReview: options.underReview ?? false,
      humanDecisionId: options.humanMeanwhile ? 'h2' : 'h1',
    },
    options.data ?? changed,
    {
      moderationStatus: options.screening ?? APPROVED,
      moderationNotes: 'screened',
      maxScore: 0,
    },
  );
}

describe('decisionAfterSave (TTW-286)', () => {
  it('records nothing for an unchanged document', () => {
    for (const now of [APPROVED, PENDING, FLAGGED, REJECTED]) {
      expect(decide({ now, data: saved })).toBeNull();
    }
  });

  it.each([APPROVED, PENDING])(
    'screens a %s design with no history as before',
    (now) => {
      expect(decide({ now })?.outcome).toBe(APPROVED);
      expect(decide({ now, data: moved, screening: FLAGGED })?.outcome).toBe(
        FLAGGED,
      );
    },
  );

  it.each([REJECTED, FLAGGED])(
    'leaves a %s design alone when no text or image changed',
    (now) => {
      expect(decide({ now, underReview: true, data: moved })).toBeNull();
    },
  );

  it.each([
    [REJECTED, APPROVED, PENDING],
    [REJECTED, PENDING, PENDING],
    [REJECTED, FLAGGED, FLAGGED],
    [REJECTED, REJECTED, REJECTED],
    [FLAGGED, APPROVED, FLAGGED],
    [FLAGGED, PENDING, FLAGGED],
    [FLAGGED, REJECTED, REJECTED],
    [PENDING, APPROVED, PENDING],
    [PENDING, FLAGGED, FLAGGED],
  ])(
    'under review: a changed %s design screened %s becomes %s',
    (now, screening, expected) => {
      expect(decide({ now, underReview: true, screening })?.outcome).toBe(
        expected,
      );
    },
  );

  it('marks an approval it held back, and only that', () => {
    expect(decide({ now: REJECTED, underReview: true })?.reasonCodes).toEqual([
      'SYSTEM_REVIEW_REQUIRED',
    ]);
    expect(
      decide({ now: PENDING, underReview: true, screening: PENDING })
        ?.reasonCodes,
    ).not.toContain('SYSTEM_REVIEW_REQUIRED');
  });

  describe('when the design moved while the save was screened', () => {
    it.each([
      [
        'a person confirmed the rejection',
        { now: REJECTED, humanMeanwhile: true },
      ],
      ['it was rejected', { read: APPROVED, now: REJECTED }],
      [
        'a person approved and only the layout changed',
        { read: PENDING, now: APPROVED, humanMeanwhile: true, data: moved },
      ],
    ])('keeps what is there: %s', (_name, options) => {
      expect(decide({ underReview: true, ...options })).toBeNull();
    });

    it('records a stricter screening of changed content', () => {
      expect(
        decide({
          read: APPROVED,
          now: FLAGGED,
          underReview: true,
          humanMeanwhile: true,
          screening: REJECTED,
        })?.outcome,
      ).toBe(REJECTED);
    });

    it('screens changed content after an approval as usual', () => {
      expect(
        decide({ read: PENDING, now: APPROVED, humanMeanwhile: true })?.outcome,
      ).toBe(APPROVED);
    });
  });
});
