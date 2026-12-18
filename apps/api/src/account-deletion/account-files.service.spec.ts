import { MediaVisibility } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { S3Service } from '../storage/s3.service';
import { designThumbnailKey } from '../designs/design-thumbnail';
import { AccountFilesService } from './account-files.service';

/** TTW-342: what is deleted and what is kept; the queries themselves run in the e2e spec. */
function setup() {
  const db = {
    design: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn(),
    },
    campaign: { findMany: jest.fn().mockResolvedValue([]) },
    campaignProduct: { updateMany: jest.fn() },
    mediaAsset: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    mediaDerivative: { deleteMany: jest.fn() },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const s3 = { deletePrivateObject: jest.fn(), deleteObject: jest.fn() };
  const service = new AccountFilesService(
    db as unknown as PrismaService,
    s3 as unknown as S3Service,
  );
  return { db, s3, service };
}

const design = (id: string, campaignId: string | null) => ({
  id,
  campaignId,
  campaignProducts: campaignId ? [{ campaignId }] : [],
});

describe('AccountFilesService', () => {
  it('deletes the avatar, unsold designs and unused uploads, and keeps sold ones', async () => {
    const { db, s3, service } = setup();
    db.design.findMany.mockResolvedValue([
      design('free', null),
      design('unsold', 'c-unsold'),
      design('sold', 'c-sold'),
    ]);
    db.campaign.findMany.mockResolvedValue([{ id: 'c-sold' }]);
    db.$queryRaw.mockResolvedValue([{ id: 'used' }]);
    db.mediaAsset.findMany.mockResolvedValue([
      {
        id: 'private',
        visibility: MediaVisibility.PRIVATE,
        originalKey: 'o',
        derivatives: [{ key: 'd' }, { key: 'o' }],
      },
      {
        id: 'public',
        visibility: MediaVisibility.PUBLIC,
        originalKey: null,
        derivatives: [{ key: 'p' }],
      },
    ]);

    await expect(service.purge('u', 'avatar')).resolves.toBe(0);

    expect(s3.deletePrivateObject.mock.calls.map(([key]) => key)).toEqual([
      'avatar',
      designThumbnailKey('free'),
      designThumbnailKey('unsold'),
      'd',
      'o',
    ]);
    expect(s3.deleteObject).toHaveBeenCalledWith('p');
    expect(db.design.deleteMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'sold' }) as unknown,
      }),
    );
  });

  it('counts a failed storage delete and leaves that row as it was', async () => {
    const { db, s3, service } = setup();
    db.design.findMany.mockResolvedValue([design('free', null)]);
    s3.deletePrivateObject.mockRejectedValue(new Error('storage down'));

    await expect(service.purge('u', null)).resolves.toBe(1);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
