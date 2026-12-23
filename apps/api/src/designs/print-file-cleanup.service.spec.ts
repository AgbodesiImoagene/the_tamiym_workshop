import {
  PRINT_FILE_CLEANUP_BATCH_SIZE,
  PRINT_FILE_GRACE_DAYS,
  PrintFileCleanupService,
} from './print-file-cleanup.service';
import { PrismaService } from '../prisma/prisma.service';
import { S3Service } from '../storage/s3.service';

const NOW = new Date('2026-12-23T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const sha = (c: string) => c.repeat(64);
const keyOf = (c: string) => `print-files/${sha(c)}.png`;
const old = new Date(NOW.getTime() - (PRINT_FILE_GRACE_DAYS + 1) * DAY);
const fresh = new Date(NOW.getTime() - DAY);

function setup(options: {
  objects: Array<{ key: string; lastModified: Date }>;
  linked?: string[];
  ordered?: string[];
  failKeys?: string[];
}) {
  const prisma = {
    designPrintFile: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          (options.linked ?? []).map((sha256) => ({ sha256 })),
        ),
    },
    $queryRaw: jest
      .fn()
      .mockResolvedValue((options.ordered ?? []).map((sha256) => ({ sha256 }))),
  };
  const s3 = {
    listPrivateObjects: jest.fn().mockResolvedValue(options.objects),
    deletePrivateObject: jest.fn((key: string) =>
      options.failKeys?.includes(key)
        ? Promise.reject(new Error('boom'))
        : Promise.resolve(),
    ),
  };
  const service = new PrintFileCleanupService(
    prisma as unknown as PrismaService,
    s3 as unknown as S3Service,
  );
  return { service, prisma, s3 };
}

describe('PrintFileCleanupService (TTW-388)', () => {
  it('lists only the print-files folder and does nothing when it is empty', async () => {
    const { service, s3 } = setup({ objects: [] });

    await expect(service.runOnce(NOW)).resolves.toEqual({
      listed: 0,
      candidates: 0,
      deleted: 0,
      failed: 0,
    });
    expect(s3.listPrivateObjects).toHaveBeenCalledWith('print-files/');
    expect(s3.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('deletes an old object that no design and no order uses', async () => {
    const { service, s3 } = setup({
      objects: [{ key: keyOf('a'), lastModified: old }],
    });

    const summary = await service.runOnce(NOW);

    expect(summary).toEqual({
      listed: 1,
      candidates: 1,
      deleted: 1,
      failed: 0,
    });
    expect(s3.deletePrivateObject).toHaveBeenCalledWith(keyOf('a'));
  });

  it('keeps an object still used by a design face', async () => {
    const { service, s3 } = setup({
      objects: [{ key: keyOf('a'), lastModified: old }],
      linked: [sha('a')],
    });

    await service.runOnce(NOW);

    expect(s3.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('keeps an object frozen into an order, even when no design uses it any more', async () => {
    const { service, s3, prisma } = setup({
      objects: [
        { key: keyOf('a'), lastModified: old },
        { key: keyOf('b'), lastModified: old },
      ],
      ordered: [sha('a')],
    });

    await service.runOnce(NOW);

    expect(s3.deletePrivateObject).toHaveBeenCalledTimes(1);
    expect(s3.deletePrivateObject).toHaveBeenCalledWith(keyOf('b'));
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('keeps a recent object: an upload may still be about to be linked', async () => {
    const { service, s3 } = setup({
      objects: [{ key: keyOf('a'), lastModified: fresh }],
    });

    const summary = await service.runOnce(NOW);

    expect(summary.candidates).toBe(0);
    expect(s3.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('never touches an object whose name is not a print-file hash', async () => {
    const { service, s3 } = setup({
      objects: [
        { key: 'print-files/readme.txt', lastModified: old },
        { key: 'print-files/ABC.png', lastModified: old },
        { key: `print-files/nested/${sha('a')}.png`, lastModified: old },
      ],
    });

    await service.runOnce(NOW);

    expect(s3.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('counts a failed delete, goes on with the others, and retries next run', async () => {
    const { service, s3 } = setup({
      objects: [
        { key: keyOf('a'), lastModified: old },
        { key: keyOf('b'), lastModified: old },
      ],
      failKeys: [keyOf('a')],
    });

    const summary = await service.runOnce(NOW);

    expect(summary).toEqual({
      listed: 2,
      candidates: 2,
      deleted: 1,
      failed: 1,
    });
    expect(s3.deletePrivateObject).toHaveBeenCalledTimes(2);
  });

  it('handles at most one batch per run', async () => {
    const objects = Array.from(
      { length: PRINT_FILE_CLEANUP_BATCH_SIZE + 5 },
      (_, i) => ({
        key: `print-files/${i.toString(16).padStart(64, '0')}.png`,
        lastModified: old,
      }),
    );
    const { service, s3 } = setup({ objects });

    const summary = await service.runOnce(NOW);

    expect(summary.candidates).toBe(PRINT_FILE_CLEANUP_BATCH_SIZE);
    expect(s3.deletePrivateObject).toHaveBeenCalledTimes(
      PRINT_FILE_CLEANUP_BATCH_SIZE,
    );
  });

  it('deletes nothing when the storage listing fails', async () => {
    const { service, s3 } = setup({ objects: [] });
    s3.listPrivateObjects.mockRejectedValue(new Error('down'));

    await expect(service.runOnce(NOW)).rejects.toThrow('down');
    expect(s3.deletePrivateObject).not.toHaveBeenCalled();
  });
});
