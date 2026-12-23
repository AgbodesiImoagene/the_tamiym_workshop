import { NotFoundException } from '@nestjs/common';
import { Readable } from 'node:stream';
import { OrderPrintFilesService } from './order-print-files.service';

const SHA = 'c'.repeat(64);
const snapshot = (printFile: unknown) => ({
  version: 1,
  capturedAt: '2026-12-23T00:00:00.000Z',
  designId: 'd1',
  designName: 'Shirt',
  productId: 'p1',
  views: [
    {
      key: 'front',
      displayName: 'Front',
      sortOrder: 0,
      productViewId: 'pv1',
      printArea: null,
      layers: [],
      ...(printFile ? { printFile } : {}),
    },
  ],
});

describe('OrderPrintFilesService (TTW-384)', () => {
  let prisma: { orderItem: { findUnique: jest.Mock } };
  let s3: { getPrivateObjectStream: jest.Mock };
  let service: OrderPrintFilesService;

  beforeEach(() => {
    prisma = { orderItem: { findUnique: jest.fn() } };
    s3 = {
      getPrivateObjectStream: jest.fn().mockResolvedValue({
        stream: Readable.from(['png']),
        contentLength: 3,
      }),
    };
    service = new OrderPrintFilesService(prisma as never, s3 as never);
  });

  it('streams the file frozen with the order item, by the hash in its snapshot', async () => {
    prisma.orderItem.findUnique.mockResolvedValue({
      designSnapshot: snapshot({ sha256: SHA, width: 10, height: 8 }),
    });
    const result = await service.open('item-1', 'front');
    expect(s3.getPrivateObjectStream).toHaveBeenCalledWith(
      `print-files/${SHA}.png`,
    );
    expect(result).toMatchObject({
      contentType: 'image/png',
      contentLength: 3,
    });
  });

  it.each([
    ['an unknown item', null],
    ['an item with no snapshot', { designSnapshot: null }],
    ['a face without a print file', { designSnapshot: snapshot(null) }],
    [
      'a hash that is not a SHA-256',
      { designSnapshot: snapshot({ sha256: '../x', width: 1, height: 1 }) },
    ],
  ])('answers 404 for %s, and never reads the storage', async (_name, row) => {
    prisma.orderItem.findUnique.mockResolvedValue(row);
    await expect(service.open('item-1', 'front')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(s3.getPrivateObjectStream).not.toHaveBeenCalled();
  });

  it('answers 404 for another face than the ones frozen', async () => {
    prisma.orderItem.findUnique.mockResolvedValue({
      designSnapshot: snapshot({ sha256: SHA, width: 1, height: 1 }),
    });
    await expect(service.open('item-1', 'back')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('answers 404 when the storage fails, without leaking why', async () => {
    prisma.orderItem.findUnique.mockResolvedValue({
      designSnapshot: snapshot({ sha256: SHA, width: 1, height: 1 }),
    });
    s3.getPrivateObjectStream.mockRejectedValue(new Error('boom'));
    await expect(service.open('item-1', 'front')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
