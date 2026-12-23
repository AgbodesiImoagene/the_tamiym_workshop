import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { S3Service } from './s3.service';

function makeService(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    S3_ENDPOINT: 'http://localhost:9000',
    S3_PUBLIC_URL: 'http://localhost:9000/public-bucket',
    S3_BUCKET: 'public-bucket',
    S3_PRIVATE_BUCKET: 'private-bucket',
    S3_ACCESS_KEY: 'test-access-key',
    S3_SECRET_KEY: 'test-secret-key',
    S3_REGION: 'us-east-1',
    S3_PUBLIC_ACL: 'true',
    ...overrides,
  };
  const config = {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
  return new S3Service(config);
}

describe('S3Service private objects (TTW-099)', () => {
  let sendSpy: jest.SpyInstance;

  beforeEach(() => {
    sendSpy = jest
      .spyOn(S3Client.prototype, 'send')
      .mockImplementation(() => Promise.resolve({}) as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('writes a private object to the private bucket, without ACL and without a public URL', async () => {
    const service = makeService();

    const result = await service.uploadPrivateObject({
      key: 'media/a1/original.png',
      buffer: Buffer.from('x'),
      contentType: 'image/png',
    });

    expect(result).toEqual({ key: 'media/a1/original.png' });
    const command = sendSpy.mock.calls[0][0] as PutObjectCommand;
    expect(command.input.Bucket).toBe('private-bucket');
    // S3_PUBLIC_ACL=true must never apply to a customer upload.
    expect(command.input.ACL).toBeUndefined();
  });

  it('fails closed when no private bucket is configured, and never falls back to the public one', async () => {
    const service = makeService({ S3_PRIVATE_BUCKET: undefined });

    await expect(
      service.uploadPrivateObject({
        key: 'media/a1/original.png',
        buffer: Buffer.from('x'),
        contentType: 'image/png',
      }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('lists private objects page by page from the private bucket, with their dates (TTW-388)', async () => {
    const day1 = new Date('2026-12-01T00:00:00Z');
    sendSpy
      .mockResolvedValueOnce({
        Contents: [
          { Key: 'print-files/a.png', LastModified: day1 },
          // No date: never reported.
          { Key: 'print-files/nodate.png' },
        ],
        IsTruncated: true,
        NextContinuationToken: 'next',
      } as never)
      .mockResolvedValueOnce({
        Contents: [{ Key: 'print-files/b.png', LastModified: day1 }],
        IsTruncated: false,
      } as never);
    const service = makeService();

    const objects = await service.listPrivateObjects('print-files/');

    expect(objects).toEqual([
      { key: 'print-files/a.png', lastModified: day1 },
      { key: 'print-files/b.png', lastModified: day1 },
    ]);
    const first = sendSpy.mock.calls[0][0] as ListObjectsV2Command;
    const second = sendSpy.mock.calls[1][0] as ListObjectsV2Command;
    expect(first.input.Bucket).toBe('private-bucket');
    expect(first.input.Prefix).toBe('print-files/');
    expect(second.input.ContinuationToken).toBe('next');
  });

  it('fails closed when listing private objects without a private bucket', async () => {
    const service = makeService({ S3_PRIVATE_BUCKET: undefined });

    await expect(
      service.listPrivateObjects('print-files/'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('refuses a private bucket that is the same as the public one', () => {
    expect(() => makeService({ S3_PRIVATE_BUCKET: 'public-bucket' })).toThrow(
      /S3_PRIVATE_BUCKET/,
    );
  });

  it('signs a read link for the private bucket that expires in 5 minutes', async () => {
    const service = makeService();

    const url = new URL(
      await service.createPrivateReadUrl('media/a1/original.png'),
    );

    expect(url.pathname).toBe('/private-bucket/media/a1/original.png');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
    expect(url.toString()).not.toContain('public-bucket');
    // Signing is local: no request is sent to the storage.
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('caps the lifetime of a signed link', async () => {
    const service = makeService();

    const url = new URL(
      await service.createPrivateReadUrl('media/a1/original.png', 86_400),
    );

    expect(Number(url.searchParams.get('X-Amz-Expires'))).toBeLessThanOrEqual(
      900,
    );
  });

  it('cannot sign a link when no private bucket is configured', async () => {
    const service = makeService({ S3_PRIVATE_BUCKET: undefined });

    await expect(
      service.createPrivateReadUrl('media/a1/original.png'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('deletes a private object from the private bucket only', async () => {
    const service = makeService();

    await service.deletePrivateObject('media/a1/original.png');

    const command = sendSpy.mock.calls[0][0] as DeleteObjectCommand;
    expect(command.input).toEqual({
      Bucket: 'private-bucket',
      Key: 'media/a1/original.png',
    });
  });

  it('refuses to delete when no private bucket is configured', async () => {
    const service = makeService({ S3_PRIVATE_BUCKET: undefined });

    await expect(
      service.deletePrivateObject('media/a1/original.png'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('streams a private object from the private bucket', async () => {
    const service = makeService();
    sendSpy.mockImplementation(() =>
      Promise.resolve({
        Body: Readable.from([Buffer.from('abc')]),
        ContentLength: 3,
      }),
    );

    const result = await service.getPrivateObjectStream('media/a1/thumb.webp');

    const command = sendSpy.mock.calls[0][0] as GetObjectCommand;
    expect(command.input.Bucket).toBe('private-bucket');
    expect(result.contentLength).toBe(3);
    const chunks: Buffer[] = [];
    for await (const chunk of result.stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('abc');
  });

  it('fails closed when the private object cannot be streamed', async () => {
    const service = makeService();
    sendSpy.mockImplementation(() => Promise.reject(new Error('boom')));

    await expect(
      service.getPrivateObjectStream('media/a1/thumb.webp'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('keeps public uploads on the public bucket with the public URL', async () => {
    const service = makeService();

    const result = await service.uploadObject({
      key: 'media/catalogue/x.webp',
      buffer: Buffer.from('x'),
      contentType: 'image/webp',
    });

    expect(result.url).toBe(
      'http://localhost:9000/public-bucket/media/catalogue/x.webp',
    );
    const command = sendSpy.mock.calls[0][0] as PutObjectCommand;
    expect(command.input.Bucket).toBe('public-bucket');
  });
});

describe('S3Service public bucket clean-up (TTW-237)', () => {
  let sendSpy: jest.SpyInstance;

  beforeEach(() => {
    sendSpy = jest.spyOn(S3Client.prototype, 'send');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lists every key under a prefix of the public bucket, following pages', async () => {
    sendSpy
      .mockResolvedValueOnce({
        Contents: [{ Key: 'thumbnails/a/thumb.webp' }, {}],
        IsTruncated: true,
        NextContinuationToken: 'next',
      } as never)
      .mockResolvedValueOnce({
        Contents: [{ Key: 'thumbnails/b/thumb.png' }],
        IsTruncated: false,
      } as never);

    const keys = await makeService().listObjectKeys('thumbnails/');

    expect(keys).toEqual(['thumbnails/a/thumb.webp', 'thumbnails/b/thumb.png']);
    const first = sendSpy.mock.calls[0][0] as ListObjectsV2Command;
    const second = sendSpy.mock.calls[1][0] as ListObjectsV2Command;
    expect(first.input).toMatchObject({
      Bucket: 'public-bucket',
      Prefix: 'thumbnails/',
    });
    expect(second.input.ContinuationToken).toBe('next');
  });

  it('fails when the listing fails, and when no public bucket is configured', async () => {
    sendSpy.mockRejectedValue(new Error('down'));
    await expect(makeService().listObjectKeys('thumbnails/')).rejects.toThrow(
      InternalServerErrorException,
    );
    await expect(
      makeService({ S3_BUCKET: undefined }).listObjectKeys('thumbnails/'),
    ).rejects.toThrow(InternalServerErrorException);
  });

  it('deletes one object of the public bucket, and fails closed otherwise', async () => {
    sendSpy.mockResolvedValue({} as never);
    await makeService().deleteObject('thumbnails/a/thumb.webp');
    const command = sendSpy.mock.calls[0][0] as DeleteObjectCommand;
    expect(command.input).toEqual({
      Bucket: 'public-bucket',
      Key: 'thumbnails/a/thumb.webp',
    });

    sendSpy.mockRejectedValue(new Error('down'));
    await expect(makeService().deleteObject('k')).rejects.toThrow(
      InternalServerErrorException,
    );
    await expect(
      makeService({ S3_BUCKET: undefined }).deleteObject('k'),
    ).rejects.toThrow(InternalServerErrorException);
  });
});
