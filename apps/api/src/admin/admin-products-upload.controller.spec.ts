import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { MEDIA_MAX_BYTES } from '../media/media.constants';
import { ProductSurchargesService } from '../products/product-surcharges.service';
import { ProductsService } from '../products/products.service';
import { AdminProductsController } from './admin-products.controller';

/**
 * TTW-298: the product image upload route refuses a file over the media limit while it is being
 * received (413), instead of buffering it whole in memory before the validator refuses it (400).
 */
describe('AdminProductsController image upload (TTW-298)', () => {
  let app: INestApplication<App>;
  const uploadProductImage = jest.fn();

  beforeAll(async () => {
    const allow = { canActivate: () => true };
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminProductsController],
      providers: [
        { provide: ProductsService, useValue: { uploadProductImage } },
        { provide: ProductSurchargesService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(allow)
      .overrideGuard(RolesGuard)
      .useValue(allow)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    uploadProductImage.mockReset();
    uploadProductImage.mockResolvedValue({ id: 'img-1' });
  });

  it('refuses a file over the media limit with 413 and never reaches the service', async () => {
    const tooBig = Buffer.alloc(MEDIA_MAX_BYTES + 1024, 1);

    const res = await request(app.getHttpServer())
      .post('/admin/products/p1/images/upload')
      .attach('file', tooBig, {
        filename: 'big.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(413);
    expect(uploadProductImage).not.toHaveBeenCalled();
  });
});
