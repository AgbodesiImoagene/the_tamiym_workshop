import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { runWithRequestContext } from '../request-context/request-context.store';
import { S3Service } from '../storage/s3.service';

/**
 * Clean-up of the print files nobody uses any more (TTW-388).
 *
 * A print file is stored once per picture (`print-files/<sha256>.png`). A face whose design
 * is edited gets a new picture and the old object stays behind; a design that is deleted
 * leaves its objects too. An object is kept while a design face points at it, or while an
 * order has frozen it (the print shop may still need it, whatever happens to the design).
 */
export const PRINT_FILE_PREFIX = 'print-files/';
/** An object younger than this is never deleted: an upload may be seconds from being linked. */
export const PRINT_FILE_GRACE_DAYS = 7;
export const PRINT_FILE_CLEANUP_BATCH_SIZE = 500;
/** Candidates are looked up in the database this many at a time. */
const LOOKUP_CHUNK = 100;

const DAY_MS = 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^print-files\/([0-9a-f]{64})\.png$/;

export interface PrintFileCleanupSummary {
  listed: number;
  candidates: number;
  deleted: number;
  failed: number;
}

@Injectable()
export class PrintFileCleanupService {
  private readonly logger = new Logger(PrintFileCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {}

  /** Daily, Africa/Lagos 02:45. Cron jobs only run on the scheduler role. */
  @Cron('45 2 * * *', { timeZone: 'Africa/Lagos' })
  async runDaily(): Promise<void> {
    const now = new Date();
    await runWithRequestContext(
      {
        requestId: `cron:print-file-cleanup:${now.toISOString()}`,
        source: 'CRON',
      },
      async () => {
        try {
          await this.runOnce(now);
        } catch {
          this.logger.error('Print file clean-up run failed');
        }
      },
    );
  }

  /**
   * One bounded pass. Idempotent: eligibility is read from the database and the storage at
   * the time of the run, a key already gone counts as deleted by the storage, and nothing in
   * the database changes. No transaction is open during a storage call.
   */
  async runOnce(now: Date = new Date()): Promise<PrintFileCleanupSummary> {
    const objects = await this.s3.listPrivateObjects(PRINT_FILE_PREFIX);
    const cutoff = now.getTime() - PRINT_FILE_GRACE_DAYS * DAY_MS;

    const old = new Map<string, string>(); // sha256 -> key
    for (const object of objects) {
      const match = KEY_PATTERN.exec(object.key);
      if (match && object.lastModified.getTime() < cutoff) {
        old.set(match[1], object.key);
      }
    }

    // Random order: an object whose delete keeps failing must not sit at the head of a fixed
    // order and starve the others of the batch.
    const shuffled = [...old.keys()].sort(() => Math.random() - 0.5);
    const batch = shuffled.slice(0, PRINT_FILE_CLEANUP_BATCH_SIZE);

    const unused: string[] = [];
    for (let i = 0; i < batch.length; i += LOOKUP_CHUNK) {
      unused.push(
        ...(await this.unusedAmong(batch.slice(i, i + LOOKUP_CHUNK))),
      );
    }

    const summary: PrintFileCleanupSummary = {
      listed: objects.length,
      candidates: batch.length,
      deleted: 0,
      failed: 0,
    };
    for (const hash of unused) {
      try {
        await this.s3.deletePrivateObject(old.get(hash) as string);
        summary.deleted += 1;
      } catch {
        // The next run retries. No key in the log.
        summary.failed += 1;
      }
    }

    if (summary.candidates > 0) {
      this.logger.log(
        `Print file clean-up: listed=${summary.listed} candidates=${summary.candidates} deleted=${summary.deleted} failed=${summary.failed}`,
      );
    }
    return summary;
  }

  /** The hashes of `hashes` that no design face and no order item refers to. */
  private async unusedAmong(hashes: string[]): Promise<string[]> {
    if (hashes.length === 0) return [];
    const [faces, frozen] = await Promise.all([
      this.prisma.designPrintFile.findMany({
        where: { sha256: { in: hashes } },
        select: { sha256: true },
      }),
      // The frozen copy of a design keeps each face's file as `"sha256":"<hash>"`.
      this.prisma.$queryRaw<{ sha256: string }[]>`
        SELECT h.sha256
        FROM unnest(${hashes}::text[]) AS h(sha256)
        WHERE EXISTS (
          SELECT 1 FROM "order_items" i
          WHERE i."designSnapshot" IS NOT NULL
            AND i."designSnapshot"::text LIKE '%' || h.sha256 || '%'
        )
      `,
    ]);
    const used = new Set([
      ...faces.map((face) => face.sha256),
      ...frozen.map((row) => row.sha256),
    ]);
    return hashes.filter((hash) => !used.has(hash));
  }
}
