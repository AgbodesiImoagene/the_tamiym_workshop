import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProductDto } from './create-product.dto';
import { UpdateProductDto } from './update-product.dto';

async function errorsFor<T extends object>(
  cls: new () => T,
  body: Record<string, unknown>,
) {
  const errors = await validate(plainToInstance(cls, body));
  return errors.map((e) => e.property);
}

describe('real-life size on product DTOs (TTW-374)', () => {
  const base = { categoryId: 'cat-1', name: 'Tee' };

  it('accepts no size, or whole millimetres of at least 1', async () => {
    await expect(errorsFor(CreateProductDto, base)).resolves.toEqual([]);
    await expect(
      errorsFor(CreateProductDto, { ...base, heightMm: 700, widthMm: 1 }),
    ).resolves.toEqual([]);
  });

  it.each([0, -5, 12.5, 'abc'])('refuses %j on create', async (value) => {
    await expect(
      errorsFor(CreateProductDto, { ...base, heightMm: value }),
    ).resolves.toContain('heightMm');
    await expect(
      errorsFor(CreateProductDto, { ...base, widthMm: value }),
    ).resolves.toContain('widthMm');
  });

  it('lets an update clear a size with null, and refuses 0', async () => {
    await expect(
      errorsFor(UpdateProductDto, { heightMm: null, widthMm: null }),
    ).resolves.toEqual([]);
    await expect(
      errorsFor(UpdateProductDto, { heightMm: 0 }),
    ).resolves.toContain('heightMm');
  });
});
