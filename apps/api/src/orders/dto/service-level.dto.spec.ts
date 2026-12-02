import { ValidationPipe } from '@nestjs/common';
import { QuoteRequestDto } from '../../pricing/dto/quote-request.dto';
import { CreateOrderDto } from './create-order.dto';

/**
 * TTW-153: the optional `serviceLevel` of a quote and of an order is written
 * like the admin writes it (capitals, trimmed) and refused when it is not a
 * plausible name.
 */
describe('serviceLevel on the quote and the order requests (TTW-153)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const base = {
    shippingAddressId: 'addr-1',
    items: [{ variantId: 'var-1', quantity: 1 }],
  };
  const quote = (extra: Record<string, unknown>) =>
    pipe.transform(
      { ...base, ...extra },
      { type: 'body', metatype: QuoteRequestDto },
    ) as Promise<QuoteRequestDto>;
  const order = (extra: Record<string, unknown>) =>
    pipe.transform(
      { ...base, ...extra },
      { type: 'body', metatype: CreateOrderDto },
    ) as Promise<CreateOrderDto>;

  it.each([
    ['a quote', quote],
    ['an order', order],
  ])('is optional on %s', async (_name, run) => {
    expect((await run({})).serviceLevel).toBeUndefined();
  });

  it.each([
    ['a quote', quote],
    ['an order', order],
  ])('writes the name in capitals on %s', async (_name, run) => {
    expect((await run({ serviceLevel: '  express ' })).serviceLevel).toBe(
      'EXPRESS',
    );
    expect((await run({ serviceLevel: 'Next day-2' })).serviceLevel).toBe(
      'NEXT DAY-2',
    );
  });

  it('treats a blank name as none', async () => {
    expect((await quote({ serviceLevel: '   ' })).serviceLevel).toBeUndefined();
  });

  it.each(['A'.repeat(31), 'EXPRESS!', '<b>EXPRESS</b>', "X'; DROP"])(
    'refuses %p',
    async (serviceLevel) => {
      await expect(quote({ serviceLevel })).rejects.toMatchObject({
        response: {
          message: expect.arrayContaining([
            expect.stringContaining('serviceLevel'),
          ]),
        },
      });
    },
  );

  it('refuses a service level that is not a string', async () => {
    await expect(quote({ serviceLevel: { $ne: 1 } })).rejects.toBeDefined();
  });
});
