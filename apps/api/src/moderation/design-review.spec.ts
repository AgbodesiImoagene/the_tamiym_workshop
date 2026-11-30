import {
  hasUnliftedRejection,
  isHeldForReview,
  latestHumanDecisionId,
  type DecisionReader,
} from './design-review';

/**
 * TTW-286: how the latest relevant decision is read. Which rows are relevant is a database
 * question, covered against Postgres by `test/design-moderation-resave.e2e-spec.ts`.
 */
describe('design review state (TTW-286)', () => {
  const reader = (latest: unknown) => {
    const findFirst = jest.fn().mockResolvedValue(latest);
    return {
      findFirst,
      db: { moderationDecision: { findFirst } } as unknown as DecisionReader,
    };
  };
  const row = (outcome: string, reasonCodes: string[] = []) => ({
    id: 'dec-1',
    outcome,
    reasonCodes,
  });

  it('reads the newest relevant decision of that design only', async () => {
    const { db, findFirst } = reader(null);

    await isHeldForReview(db, 'design-1');

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          subjectType: 'DESIGN',
          subjectId: 'design-1',
        }),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it.each([
    [null, false],
    [row('REJECTED'), true],
    [row('FLAGGED'), true],
    [row('PENDING', ['SYSTEM_REVIEW_REQUIRED']), true],
    [row('APPROVED', ['ADMIN_APPROVE']), false],
  ])('holds a design for review: %j gives %s', async (latest, expected) => {
    await expect(isHeldForReview(reader(latest).db, 'd')).resolves.toBe(
      expected,
    );
  });

  it.each([
    [null, false],
    [row('REJECTED'), true],
    [row('PENDING', ['SYSTEM_REJECTION_HELD']), true],
    [row('FLAGGED', ['SYSTEM_REJECTION_HELD']), true],
    [row('APPROVED', ['APPEAL_OVERTURNED']), false],
  ])('keeps a rejection unlifted: %j gives %s', async (latest, expected) => {
    await expect(hasUnliftedRejection(reader(latest).db, 'd')).resolves.toBe(
      expected,
    );
  });

  it('lets a person lift a rejection only by approving', async () => {
    const { db, findFirst } = reader(null);

    await hasUnliftedRejection(db, 'design-1');

    expect(findFirst.mock.calls[0][0].where.OR).toContainEqual({
      actorKind: { in: ['ADMIN', 'APPEAL_RESOLUTION'] },
      outcome: 'APPROVED',
    });
  });

  it('names the latest decision a person took, or none', async () => {
    await expect(
      latestHumanDecisionId(reader(row('APPROVED')).db, 'd'),
    ).resolves.toBe('dec-1');
    await expect(latestHumanDecisionId(reader(null).db, 'd')).resolves.toBe(
      null,
    );
  });
});
