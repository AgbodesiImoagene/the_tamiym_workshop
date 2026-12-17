import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { UserRole, UserStatus } from '../src/generated/prisma/client';
import { AuthSurface } from '../src/generated/prisma/enums';
import { MAIL_QUEUE_NAME } from '../src/constants';

const PASSWORD = 'Str0ng!Passw0rd';
const RUN = `ttw339${Date.now()}`;

/** TTW-339: one account's details for the admin Users page. Real PostgreSQL, Redis and HTTP. */
describe('Admin user details (TTW-339)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const productIds: string[] = [];
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    jest
      .spyOn(
        app.get<Queue>(getQueueToken(MAIL_QUEUE_NAME), { strict: false }),
        'add',
      )
      .mockResolvedValue({} as never);
  });

  beforeEach(async () => {
    await resetAuthIpRateLimits();
  });

  afterAll(async () => {
    if (prisma) {
      const mine = { in: userIds };
      await prisma.payout.deleteMany({ where: { recipientUserId: mine } });
      await prisma.order.deleteMany({ where: { userId: mine } });
      await prisma.design.deleteMany({ where: { userId: mine } });
      await prisma.campaign.deleteMany({ where: { organizerId: mine } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { slug: `${RUN}-tees` } });
      await prisma.organizerApplication.deleteMany({ where: { userId: mine } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: mine } });
      await prisma.user.deleteMany({ where: { id: mine } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  async function makeUser(
    label: string,
    data: {
      role?: UserRole;
      status?: UserStatus;
      adminRoleId?: string;
      phone?: string;
      avatarKey?: string;
    } = {},
  ) {
    counter += 1;
    const user = await prisma.user.create({
      data: {
        email: `${RUN}-${label}-${counter}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: data.role ?? UserRole.CUSTOMER,
        status: data.status ?? UserStatus.ACTIVE,
        firstName: 'Ada',
        lastName: label,
        phone: data.phone,
        avatarKey: data.avatarKey,
        adminRoleId: data.adminRoleId,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    return user;
  }

  /** An admin whose role holds exactly `permissions`, signed in with TOTP. */
  async function signedInAdmin(permissions: string[]) {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `${RUN}-role-${counter}`,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    roleIds.push(role.id);
    const user = await makeUser('admin', {
      role: UserRole.ADMIN,
      adminRoleId: role.id,
    });
    const challenge = await authService.login(
      { email: user.email, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) throw new Error('expected MFA');
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrollment.secret),
    );
    return { ...user, accessToken: session.access_token };
  }

  const get = (token: string, path: string) =>
    request(app.getHttpServer())
      .get(`/v1${path}`)
      .set('Authorization', `Bearer ${token}`);

  it('returns exactly the listed fields, counts, latest application and addresses, and no secret', async () => {
    const admin = await signedInAdmin(['users.view']);
    const user = await makeUser('rich', {
      role: UserRole.ORGANIZER,
      phone: '+2348030000000',
      avatarKey: `avatars/${RUN}`,
    });

    const address = (line1: string, isDefault: boolean) =>
      prisma.address.create({
        data: {
          userId: user.id,
          recipientName: 'Ada Rich',
          phone: '+2348031111111',
          addressLine1: line1,
          city: 'Ikeja',
          state: 'Lagos',
          isDefault,
          instructions: 'gate code 1234',
        },
      });
    const other = await address('2 Second Street', false);
    const main = await address('1 Main Street', true);

    const application = (organisationName: string, createdAt: Date) =>
      prisma.organizerApplication.create({
        data: {
          userId: user.id,
          organisationName,
          intendedUse: 'Club fundraising',
          termsVersion: 'v1',
          termsAcceptedAt: createdAt,
          policyVersion: 'v1',
          status: 'APPROVED',
          internalNotes: 'internal only',
          customerVisibleReason: 'Welcome',
          createdAt,
        },
      });
    await application('Old club', new Date('2026-01-01T00:00:00.000Z'));
    await application('New club', new Date('2026-06-01T00:00:00.000Z'));

    const product = await prisma.product.create({
      data: {
        name: `${RUN} tee`,
        slug: `${RUN}-tee`,
        category: { create: { name: `${RUN} tees`, slug: `${RUN}-tees` } },
      },
    });
    productIds.push(product.id);
    for (const name of ['a', 'b', 'c']) {
      await prisma.design.create({
        data: {
          userId: user.id,
          productId: product.id,
          name,
          designData: {},
          shareToken: `${RUN}-share-${name}`,
        },
      });
    }
    const campaigns = [];
    for (const n of [1, 2]) {
      campaigns.push(
        await prisma.campaign.create({
          data: {
            organizerId: user.id,
            title: `Campaign ${n}`,
            slug: `${RUN}-campaign-${n}`,
          },
        }),
      );
    }
    await prisma.order.create({
      data: {
        userId: user.id,
        shippingAddressId: main.id,
        subtotalAmount: 1000,
        totalAmount: 1000,
        shipLine1: '1 Main Street',
        shipCity: 'Ikeja',
        shipState: 'Lagos',
      },
    });
    await prisma.payout.create({
      data: {
        campaignId: campaigns[0].id,
        recipientUserId: user.id,
        amount: 500,
      },
    });
    await prisma.userPayoutProfile.create({
      data: {
        userId: user.id,
        bankCode: '058',
        accountName: 'Ada Rich',
        accountNumber: '0123456789',
      },
    });

    const res = await get(admin.accessToken, `/admin/users/${user.id}`).expect(
      200,
    );

    const addressShape = (id: string, line1: string, isDefault: boolean) => ({
      id,
      recipientName: 'Ada Rich',
      phone: '+2348031111111',
      addressLine1: line1,
      addressLine2: null,
      city: 'Ikeja',
      state: 'Lagos',
      postalCode: null,
      country: 'Nigeria',
      landmark: null,
      isDefault,
    });
    expect(res.body).toEqual({
      id: user.id,
      firstName: 'Ada',
      lastName: 'rich',
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt!.toISOString(),
      phone: '+2348030000000',
      role: 'ORGANIZER',
      status: 'ACTIVE',
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: null,
      counts: { orders: 1, campaigns: 2, designs: 3, payouts: 1 },
      organizerApplication: {
        status: 'APPROVED',
        organisationName: 'New club',
        intendedUse: 'Club fundraising',
        createdAt: '2026-06-01T00:00:00.000Z',
        reviewedAt: null,
        customerVisibleReason: 'Welcome',
      },
      addresses: [
        addressShape(main.id, '1 Main Street', true),
        addressShape(other.id, '2 Second Street', false),
      ],
    });
    expect(JSON.stringify(res.body)).not.toMatch(
      /passwordHash|avatarKey|avatars\/|internal only|0123456789|shareToken|gate code/,
    );
  });

  it('answers with empty values for an account that has nothing yet, suspended included', async () => {
    const admin = await signedInAdmin(['users.view']);
    const user = await makeUser('bare', { status: UserStatus.SUSPENDED });
    const res = await get(admin.accessToken, `/admin/users/${user.id}`).expect(
      200,
    );
    expect(res.body).toMatchObject({
      status: 'SUSPENDED',
      phone: null,
      counts: { orders: 0, campaigns: 0, designs: 0, payouts: 0 },
      organizerApplication: null,
      addresses: [],
    });
  });

  it('answers 404 for an admin, a deleted account and an unknown id', async () => {
    const admin = await signedInAdmin(['users.view']);
    const deleted = await makeUser('deleted', { status: UserStatus.DELETED });
    for (const id of [admin.id, deleted.id, `${RUN}-nobody`]) {
      await get(admin.accessToken, `/admin/users/${id}`).expect(404);
    }
  });

  it('refuses no session (401), a customer (403) and an admin without users.view (403)', async () => {
    const target = await makeUser('target');
    await request(app.getHttpServer())
      .get(`/v1/admin/users/${target.id}`)
      .expect(401);

    const login = await authService.login(
      { email: target.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    await get(
      (login as { access_token: string }).access_token,
      `/admin/users/${target.id}`,
    ).expect(403);

    const noView = await signedInAdmin(['admins.view']);
    await get(noView.accessToken, `/admin/users/${target.id}`).expect(403);
  });

  it('does not capture the static routes: /page and /admins keep their own permission', async () => {
    const admin = await signedInAdmin(['users.view']);
    const page = await get(admin.accessToken, '/admin/users/page').expect(200);
    expect(page.body).toHaveProperty('items');
    await get(admin.accessToken, '/admin/users/admins').expect(403);
  });
});
