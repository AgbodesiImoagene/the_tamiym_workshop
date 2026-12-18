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

describe('decisionAfterSave: what becomes printable counts as a change (TTW-287)', () => {
  const layer = (text: string, visible: boolean) => ({
    type: 'IText',
    text,
    visible,
  });
  const front = (objects: object[], layers?: object[]) => ({
    views: { front: { fabricJson: { objects }, ...(layers && { layers }) } },
  });

  /** An admin approves while the save of `after` over `before` is being screened. */
  const approvedMeanwhile = (before: object, after: object) =>
    decisionAfterSave(
      { status: PENDING, humanDecisionId: 'h1' },
      {
        status: APPROVED,
        designData: before,
        underReview: false,
        humanDecisionId: 'h2',
      },
      after,
      {
        moderationStatus: REJECTED,
        moderationNotes: 'screened',
        maxScore: 1,
      },
    );

  it.each([
    [
      'a hidden text is shown',
      front([layer('Words', false)]),
      front([layer('Words', true)]),
    ],
    [
      'hiding a layer makes the legacy list printable',
      front([layer('Front', true)], [layer('Legacy', true)]),
      front([layer('Front', false)], [layer('Legacy', true)]),
    ],
  ])('records the stricter screening when %s', (_name, before, after) => {
    expect(approvedMeanwhile(before, after)?.outcome).toBe(REJECTED);
  });

  it('holds for review when that screening could not answer, as for changed words', () => {
    expect(
      decisionAfterSave(
        { status: PENDING, humanDecisionId: 'h1' },
        {
          status: APPROVED,
          designData: front([layer('Words', false)]),
          underReview: false,
          humanDecisionId: 'h2',
        },
        front([layer('Words', true)]),
        { moderationStatus: PENDING, moderationNotes: 'off', maxScore: 0 },
      )?.outcome,
    ).toBe(PENDING);
  });

  it('keeps the approval when the printed texts only moved', () => {
    expect(
      approvedMeanwhile(
        front([layer('Words', true)]),
        front([{ ...layer('Words', true), left: 90 }]),
      ),
    ).toBeNull();
  });

  it('leaves a rejection in force when a layer is only shown or hidden', () => {
    expect(
      decisionAfterSave(
        { status: REJECTED, humanDecisionId: 'h1' },
        {
          status: REJECTED,
          designData: front([layer('Words', true)]),
          underReview: true,
          humanDecisionId: 'h1',
        },
        front([layer('Words', false)]),
        { moderationStatus: APPROVED, moderationNotes: 'ok', maxScore: 0 },
      ),
    ).toBeNull();
  });
});

describe('decisionAfterSave: newly printed words under a standing verdict (TTW-287)', () => {
  const layer = (text: string, visible = true) => ({
    type: 'IText',
    text,
    visible,
  });
  const front = (objects: object[], layers?: object[]) => ({
    views: { front: { fabricJson: { objects }, ...(layers && { layers }) } },
  });
  const mild = layer('Mild');

  /** Documents with the same words where the save makes `Worse` printable. */
  const newlyPrinted: Array<[string, object, object]> = [
    [
      'a hidden text is shown',
      front([mild, layer('Worse', false)]),
      front([mild, layer('Worse')]),
    ],
    [
      'hiding a layer makes the legacy list printable',
      front([mild], [layer('Worse')]),
      front([layer('Mild', false)], [layer('Worse')]),
    ],
    [
      'a legacy text moves into the printed list',
      front([mild], [layer('Worse')]),
      front([mild, layer('Worse')]),
    ],
  ];

  const flaggedSave = (
    before: object,
    after: object,
    screening: ModerationStatus,
    asRead: { status: ModerationStatus; humanDecisionId: string } = {
      status: FLAGGED,
      humanDecisionId: 'h1',
    },
    status: ModerationStatus = FLAGGED,
  ) =>
    decisionAfterSave(
      asRead,
      {
        status,
        designData: before,
        underReview: true,
        humanDecisionId: 'h1',
      },
      after,
      {
        moderationStatus: screening,
        moderationNotes: 'screened',
        maxScore: 1,
      },
    );

  describe.each(newlyPrinted)('when %s', (_name, before, after) => {
    it('records a rejection over a flag', () => {
      expect(flaggedSave(before, after, REJECTED)?.outcome).toBe(REJECTED);
    });

    it('records it too when the flag arrived during the screening', () => {
      expect(
        flaggedSave(before, after, REJECTED, {
          status: PENDING,
          humanDecisionId: 'h0',
        })?.outcome,
      ).toBe(REJECTED);
    });

    it.each([APPROVED, PENDING, FLAGGED])(
      'leaves the flag alone when the screening answers %s',
      (screening) => {
        expect(flaggedSave(before, after, screening)).toBeNull();
      },
    );

    it('records nothing over a rejection, which nothing is stricter than', () => {
      expect(
        flaggedSave(
          before,
          after,
          REJECTED,
          { status: REJECTED, humanDecisionId: 'h1' },
          REJECTED,
        ),
      ).toBeNull();
    });
  });

  it('keeps ignoring a stricter screening when only the layout changed', () => {
    expect(
      flaggedSave(
        front([mild]),
        front([{ ...mild, left: 90 } as typeof mild]),
        REJECTED,
      ),
    ).toBeNull();
  });
});
