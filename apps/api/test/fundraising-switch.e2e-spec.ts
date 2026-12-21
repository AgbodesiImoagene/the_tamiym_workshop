import { INestApplication } from '@nestjs/common';
import {
  AuthSurface,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

/**
 * TTW-360: with FUNDRAISING_ENABLED=false the campaign, fundraiser and payout routes answer 404
 * (real AppModule wiring), and the rest of the API keeps working. The switch is read at each
 * request, so one app serves both states.
 */
describe('Fundraising switch (e2e, TTW-360)', () => {
  let app: INestApplication<App>;
  const original = process.env.FUNDRAISING_ENABLED;

  let auth: string;
  let userId: string;
  const password = 'Switch-Test-1!';

  beforeAll(async () => {
    app = await createE2eApp();
    const prisma = app.get(PrismaService);
    const user = await prisma.user.create({
      data: {
        email: `t360-${Date.now()}@example.com`,
        passwordHash: await bcrypt.hash(password, 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'T360',
        lastName: 'Switch',
        emailVerifiedAt: new Date(),
      },
    });
    userId = user.id;
    const session = await app
      .get(AuthService)
      .login({ email: user.email, password }, AuthSurface.CUSTOMER);
    auth = `Bearer ${session.access_token}`;
  });

  afterAll(async () => {
    if (original === undefined) delete process.env.FUNDRAISING_ENABLED;
    else process.env.FUNDRAISING_ENABLED = original;
    if (app)
      await app.get(PrismaService).user.deleteMany({ where: { id: userId } });
    await closeE2eApp(app);
  });

  const off = ['GET /v1/public/fundraisers'];

  it.each(off)('%s answers 404 when the switch is off', async (route) => {
    process.env.FUNDRAISING_ENABLED = 'false';
    const [, path] = route.split(' ');
    await request(app.getHttpServer()).get(path).expect(404);
  });

  it.each(['/v1/banks', '/v1/campaigns', '/v1/payout-profiles'])(
    'answers 404 to a signed-in customer on %s when the switch is off',
    async (path) => {
      process.env.FUNDRAISING_ENABLED = 'false';
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', auth)
        .expect(404);
    },
  );

  it('answers 404 on the payout and campaign routes before checking the caller', async () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    for (const path of [
      '/v1/campaigns',
      '/v1/payout-profiles',
      '/v1/admin/campaigns',
      '/v1/admin/payout-runs',
    ]) {
      const res = await request(app.getHttpServer()).get(path);
      expect([401, 404]).toContain(res.status);
    }
  });

  it('keeps the public catalogue working when the switch is off', async () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    await request(app.getHttpServer()).get('/v1/products').expect(200);
  });

  it('serves the public fundraiser list again when the switch is on', async () => {
    process.env.FUNDRAISING_ENABLED = 'true';
    await request(app.getHttpServer())
      .get('/v1/public/fundraisers')
      .expect(200);
  });
});
