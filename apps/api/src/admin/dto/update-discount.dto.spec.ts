import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateDiscountDto } from './create-discount.dto';
import { UpdateDiscountDto } from './update-discount.dto';

/** Same options as the global pipe. */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
});
const validate = (value: Record<string, unknown>) =>
  pipe.transform(value, { type: 'body', metatype: UpdateDiscountDto });

describe('UpdateDiscountDto null handling (TTW-333)', () => {
  it.each(['code', 'startAt', 'endAt', 'maxRedemptions', 'minOrderAmount'])(
    'accepts null for %s (clear)',
    async (field) => {
      const out = (await validate({ [field]: null })) as Record<
        string,
        unknown
      >;
      expect(out[field]).toBeNull();
    },
  );

  it.each(['valuePercent', 'valueAmount', 'currency'])(
    'rejects null for %s (cannot be cleared)',
    async (field) => {
      await expect(validate({ [field]: null })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );
});

describe('CreateDiscountDto null handling (TTW-333)', () => {
  it.each(['valuePercent', 'valueAmount', 'currency'])(
    'rejects null for %s',
    async (field) => {
      await expect(
        pipe.transform(
          { type: 'FIXED', scope: 'ORDER', [field]: null },
          { type: 'body', metatype: CreateDiscountDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});

describe('UpdateDiscountDto Swagger schema (TTW-333)', () => {
  const meta = (field: string) =>
    Reflect.getMetadata(
      'swagger/apiModelProperties',
      UpdateDiscountDto.prototype,
      field,
    ) as { type?: unknown; nullable?: boolean };

  it.each([
    ['code', String],
    ['startAt', String],
    ['endAt', String],
    ['minOrderAmount', Number],
    ['maxRedemptions', Number],
  ])('documents %s as a nullable scalar, not an object', (field, type) => {
    expect(meta(field).nullable).toBe(true);
    expect(meta(field).type).toBe(type);
  });
});
