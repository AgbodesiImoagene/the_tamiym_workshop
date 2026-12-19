import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { CampaignsService } from '../src/fundraising/campaigns.service';
import {
  CampaignStatus,
  ModerationStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

/**
 * TTW-141: a campaign ends once. Real Postgres: concurrent page hits on an expired campaign give one
 * ENDED transition, one audit entry and one organiser email that is really queued (not suppressed);
 * a late end run cannot end a campaign an admin has just extended.
 */
describe('Campaign end happens once (TTW-141)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let campaigns: CampaignsService;
  const userIds: string[] = [];
  const campaignIds: string[] = [];

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    campaigns = app.get(CampaignsService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.notificationOutbox.deleteMany({
        where: { recipientUserId: { in: userIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { entityId: { in: campaignIds } },
      });
      await prisma.campaign.deleteMany({ where: { id: { in: campaignIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await closeE2eApp(app);
  });

  async function expiredCampaign() {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const user = await prisma.user.create({
      data: {
        email: `t141-${stamp}@example.com`,
        passwordHash: await bcrypt.hash('TestPassword1!', 4),
        role: UserRole.ORGANIZER,
        status: UserStatus.ACTIVE,
        firstName: 'T141',
        lastName: 'Organiser',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    const campaign = await prisma.campaign.create({
      data: {
        organizerId: user.id,
        title: `T141 drive ${stamp}`,
        slug: `t141-drive-${stamp}`,
        status: CampaignStatus.ACTIVE,
        moderationStatus: ModerationStatus.APPROVED,
        currentAmount: 5000,
        startDate: new Date(Date.now() - 10 * 86_400_000),
        endDate: new Date(Date.now() - 60_000),
        approvedRevision: 1,
      },
    });
    campaignIds.push(campaign.id);
    return { user, campaign };
  }

  it('ends an expired campaign once under concurrent page hits, with one queued email', async () => {
    const { campaign } = await expiredCampaign();

    const results = await Promise.all(
      Array.from({ length: 5 }, () => campaigns.getBySlug(campaign.slug)),
    );
    expect(results.every((r) => r.status === CampaignStatus.ENDED)).toBe(true);

    const stored = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(stored.status).toBe(CampaignStatus.ENDED);

    const mails = await prisma.notificationOutbox.findMany({
      where: {
        dedupeKey: { startsWith: `organiser.campaign.ended:${campaign.id}` },
      },
    });
    expect(mails).toHaveLength(1);
    expect(mails[0].suppressed).toBe(false);
    expect(mails[0].eventName).toBe('organiser.campaign.ended');

    const audits = await prisma.auditLog.count({
      where: { entityId: campaign.id, eventName: 'system.campaign.ended' },
    });
    expect(audits).toBe(1);
  });

  it('a late end run cannot end a campaign that was extended in the meantime', async () => {
    const { campaign } = await expiredCampaign();
    const staleRead = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });

    // An admin extends it after the end run read it as expired.
    await campaigns.extendForAdmin(
      campaign.id,
      new Date(Date.now() + 30 * 86_400_000).toISOString(),
    );

    const ended = await (
      campaigns as unknown as {
        transitionCampaignToEnded: (c: unknown, now: Date) => Promise<boolean>;
      }
    ).transitionCampaignToEnded(staleRead, new Date());
    expect(ended).toBe(false);

    const stored = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(stored.status).toBe(CampaignStatus.ACTIVE);
    const mails = await prisma.notificationOutbox.count({
      where: {
        dedupeKey: { startsWith: `organiser.campaign.ended:${campaign.id}` },
      },
    });
    expect(mails).toBe(0);
  });
});
