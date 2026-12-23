import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { PrismaService } from '../prisma/prisma.service';
import { S3Service } from '../storage/s3.service';
import {
  PRINT_FILE_CONTENT_TYPE,
  printFileKey,
} from '../designs/design-print-file';
import { printFileOfSnapshot } from './order-item-design-snapshot';

/**
 * Admin read of the print file of one face of an order item (TTW-384). Only the file frozen
 * with the item is read, by the hash in its snapshot: a later edit of the design never
 * changes it. Every failure is the same 404.
 */
@Injectable()
export class OrderPrintFilesService {
  private readonly logger = new Logger(OrderPrintFilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {}

  async open(
    itemId: string,
    viewKey: string,
  ): Promise<{
    stream: Readable;
    contentLength?: number;
    contentType: string;
  }> {
    const item = await this.prisma.orderItem.findUnique({
      where: { id: itemId },
      select: { designSnapshot: true },
    });
    const file = printFileOfSnapshot(item?.designSnapshot, viewKey);
    if (!file) throw new NotFoundException('Print file not found');
    try {
      const { stream, contentLength } = await this.s3.getPrivateObjectStream(
        printFileKey(file.sha256),
      );
      return { stream, contentLength, contentType: PRINT_FILE_CONTENT_TYPE };
    } catch {
      this.logger.warn(`Print file object unavailable for item ${itemId}`);
      throw new NotFoundException('Print file not found');
    }
  }
}
