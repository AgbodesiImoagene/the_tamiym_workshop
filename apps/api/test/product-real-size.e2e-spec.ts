import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-374: the optional real-life height and width. Runs the production
 * AppModule against real Postgres: column defaults, routes, guards, DTO
 * validation and the customer and admin reads.
 */
describe('Product badge flags (e2e)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminAuth: string;
  let categoryId: string;
  const createdUserIds: string[] = [];

  const server = () => app.getHttpServer();

  async function makeUser(role: UserRole, label: string) {
    const email = `size-${label}-${suffix}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role,
        // TTW-323: catalog, price and stock writes need a permission.
        adminRoleId: role === UserRole.ADMIN ? SUPER_ADMIN_ROLE_ID : null,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Size',
        lastName: label,
      },
    });
    createdUserIds.push(user.id);
    return email;
  }

  function storedSize(id: string) {
    return prisma.product.findUniqueOrThrow({
      where: { id },
      select: { heightMm: true, widthMm: true },
    });
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);

    const category = await prisma.category.create({
      data: {
        name: `Size Cat ${suffix}`,
        slug: `size-cat-${suffix}`,
      },
    });
    categoryId = category.id;

    const adminEmail = await makeUser(UserRole.ADMIN, 'admin');
    const challenge = await authService.login(
      { email: adminEmail, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) {
      throw new Error('expected MFA enrollment challenge');
    }
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrollment.secret),
    );
    adminAuth = `Bearer ${session.access_token}`;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: { actorUserId: { in: createdUserIds } },
    });
    await prisma.product.deleteMany({ where: { categoryId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.authSession.deleteMany({
      where: { userId: { in: createdUserIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await closeE2eApp(app);
  });

  const post = (body: Record<string, unknown>) =>
    request(server())
      .post('/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({ categoryId, ...body });

  it('creates a product without a size: both are null', async () => {
    const res = await post({ name: `Size None ${suffix}` }).expect(201);
    expect(res.body).toMatchObject({ heightMm: null, widthMm: null });
    await expect(storedSize(res.body.id)).resolves.toEqual({
      heightMm: null,
      widthMm: null,
    });
  });

  it('creates, reads, changes and clears the size', async () => {
    const res = await post({
      name: `Size Set ${suffix}`,
      heightMm: 700,
      widthMm: 500,
    }).expect(201);
    const id = res.body.id as string;
    await expect(storedSize(id)).resolves.toEqual({
      heightMm: 700,
      widthMm: 500,
    });

    const detail = await request(server())
      .get(`/v1/admin/products/${id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(detail.body).toMatchObject({ heightMm: 700, widthMm: 500 });

    const patch = (body: Record<string, unknown>) =>
      request(server())
        .patch(`/v1/admin/products/${id}`)
        .set('Authorization', adminAuth)
        .send(body);

    await patch({ heightMm: 650 }).expect(200);
    await expect(storedSize(id)).resolves.toEqual({
      heightMm: 650,
      widthMm: 500,
    });

    await patch({ description: 'unrelated' }).expect(200);
    await expect(storedSize(id)).resolves.toEqual({
      heightMm: 650,
      widthMm: 500,
    });

    await patch({ heightMm: null, widthMm: null }).expect(200);
    await expect(storedSize(id)).resolves.toEqual({
      heightMm: null,
      widthMm: null,
    });
  });

  it.each([0, -1, 12.5])('refuses %j and stores nothing', async (v) => {
    const name = `Size Bad ${String(v)} ${suffix}`;
    await post({ name, heightMm: v }).expect(400);
    await post({ name, widthMm: v }).expect(400);
    await expect(prisma.product.count({ where: { name } })).resolves.toBe(0);
  });
});
