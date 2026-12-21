import { NotFoundException } from '@nestjs/common';
import { isFundraisingEnabled } from './fundraising-switch';
import { FundraisingEnabledGuard } from '../common/fundraising-enabled.guard';
import { CampaignExpiryService } from '../fundraising/campaign-expiry.service';
import { PayoutRunSchedulerService } from '../payouts/payout-run-scheduler.service';

describe('isFundraisingEnabled (TTW-360)', () => {
  it.each([undefined, '', 'true', '1', 'on', 'yes', 'anything'])(
    'stays on when the value is %p',
    (raw) => {
      expect(isFundraisingEnabled(raw)).toBe(true);
    },
  );

  it.each(['false', 'FALSE', ' false ', '0', 'off', 'Off'])(
    'is off when the value is %p',
    (raw) => {
      expect(isFundraisingEnabled(raw)).toBe(false);
    },
  );
});

describe('FundraisingEnabledGuard (TTW-360)', () => {
  const guard = new FundraisingEnabledGuard();
  const original = process.env.FUNDRAISING_ENABLED;

  afterEach(() => {
    if (original === undefined) delete process.env.FUNDRAISING_ENABLED;
    else process.env.FUNDRAISING_ENABLED = original;
  });

  it('lets the request through when the switch is on', () => {
    delete process.env.FUNDRAISING_ENABLED;
    expect(guard.canActivate()).toBe(true);
  });

  it('answers 404 when the switch is off, as if the route did not exist', () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    expect(() => guard.canActivate()).toThrow(NotFoundException);
  });

  it('reads the switch at each request, so it can be flipped without a restart in tests', () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    expect(() => guard.canActivate()).toThrow(NotFoundException);
    process.env.FUNDRAISING_ENABLED = 'true';
    expect(guard.canActivate()).toBe(true);
  });
});

describe('Fundraising crons (TTW-360)', () => {
  const original = process.env.FUNDRAISING_ENABLED;
  beforeEach(() => {
    process.env.FUNDRAISING_ENABLED = 'false';
  });
  afterEach(() => {
    if (original === undefined) delete process.env.FUNDRAISING_ENABLED;
    else process.env.FUNDRAISING_ENABLED = original;
  });

  it('does not end any campaign while the switch is off', async () => {
    const campaigns = { endExpiredCampaigns: jest.fn() };
    await new CampaignExpiryService(campaigns as never).endExpiredCampaigns();
    expect(campaigns.endExpiredCampaigns).not.toHaveBeenCalled();
  });

  it('does not schedule any payout run while the switch is off', async () => {
    const prisma = { siteSettings: { findUnique: jest.fn() } };
    const service = new PayoutRunSchedulerService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await service.scheduleDuePayoutRuns();
    expect(prisma.siteSettings.findUnique).not.toHaveBeenCalled();
  });
});
