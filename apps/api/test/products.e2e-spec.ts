import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

describe('Products (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  describe('GET /v1/categories', () => {
    it('should return 200 and array of categories', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/categories')
        .expect(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });

  describe('GET /v1/products', () => {
    it('should return 200 and a page of products', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/products')
        .expect(200);
      expect(Array.isArray(res.body.items)).toBe(true);
      expect(res.body).toMatchObject({ page: 1, limit: 10 });
      expect(res.body.total).toBeGreaterThanOrEqual(res.body.items.length);
    });

    it('walks every page without a duplicate or a gap (TTW-356)', async () => {
      const ids: string[] = [];
      let total = -1;
      for (let page = 1; page <= 100; page += 1) {
        const res = await request(app.getHttpServer())
          .get('/v1/products')
          .query({ limit: 50, page })
          .expect(200);
        total = res.body.total;
        ids.push(...res.body.items.map((p: { id: string }) => p.id));
        if (page >= res.body.totalPages) break;
      }
      expect(ids).toHaveLength(total);
      expect(new Set(ids).size).toBe(total);
    });

    it('refuses a page below 1, a page above the cap and a limit above 50', async () => {
      const get = (query: Record<string, string>) =>
        request(app.getHttpServer()).get('/v1/products').query(query);
      await get({ limit: '51' }).expect(400);
      await get({ page: '0' }).expect(400);
      await get({ page: '1000001' }).expect(400);
    });

    it('should accept query params categoryId and available', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/products')
        .query({ categoryId: 'cat-1', available: 'true' })
        .expect(200);
      expect(Array.isArray(res.body.items)).toBe(true);
    });
  });
});
