/**
 * Populate a test database with deterministic dummy data for e2e flows.
 *
 * Usage:
 * pnpm run seed:e2e
 *
 * Safety:
 * - Refuses to run unless the database URL or NODE_ENV looks test-like.
 * - Override only when intentional with ALLOW_NON_TEST_DATABASE_SEED=true.
 */
import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import {
  ADMIN_MANAGER_ROLE_ID,
  SUPER_ADMIN_ROLE_ID,
} from '../src/auth/admin-permissions';
import {
  CampaignStatus,
  CurrencyCode,
  DeadLetterAckStatus,
  LedgerEntryType,
  MediaAssetStatus,
  MediaDerivativeType,
  MediaSourceType,
  MediaVisibility,
  ModerationStatus,
  NotificationAttemptOutcome,
  NotificationChannel,
  NotificationStatus,
  OrderItemSnapshotSource,
  PaymentProvider,
  PaymentStatus,
  PayoutMode,
  PayoutRunStatus,
  PayoutStatus,
  ProductStatus,
  RefundStatus,
  ShippingRateProvider,
  ShippingRuleMatchType,
  TokenType,
  UserRole,
  UserStatus,
  VirusScanStatus,
} from '../src/generated/prisma/client';
import {
  assertTestDatabase,
  closePrismaScriptContext,
  createPrismaScriptContext,
} from './_prisma-script-client';
import { clearFixtureData } from './seed-e2e-clear-fixtures';
import { seedE2eSiteSettings } from './seed-e2e-site-settings';
import {
  decodeMfaEncryptionKey,
  encryptTotpSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  MFA_TOTP_KEY_VERSION,
} from '../src/auth/admin-mfa.crypto';
import {
  ORGANIZER_ONBOARDING_POLICY_VERSION,
  ORGANIZER_TERMS_VERSION,
} from '../src/organizer/organizer.constants';

const FIXTURE_PASSWORD = 'TestPassword1!';

/**
 * Deactivated geo rows for the admin zone area picker spec (TTW-209). Keep in
 * sync with `tests/e2e/fixtures/seed-data.ts`.
 */
const E2E_DORMANT_STATE = { code: 'ZZ', name: 'E2E Dormant State' };
const E2E_DORMANT_LGA_NAME = 'E2E Dormant LGA';
/** Deterministic admin TOTP secret for Playwright MFA challenge (TTW-023). */
const E2E_ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
/**
 * Deterministic recovery codes for the primary e2e admin only (hashed at rest).
 * Multiple codes so Playwright recovery smoke stays idempotent under CI retries.
 * Keep in sync with `E2E_ADMIN_RECOVERY_CODES` in tests/e2e/fixtures/identities.ts.
 */
const E2E_ADMIN_RECOVERY_CODES = [
  'A1B2-C3D4-E5F6-7890-ABCD-EF01-2345-6789',
  'B2C3-D4E5-F678-90AB-CDEF-0123-4567-89AB',
  'C3D4-E5F6-7890-ABCD-EF01-2345-6789-ABCD',
] as const;
/** Distinct from primary — `codeHash` is globally unique. */
const E2E_APPROVER_RECOVERY_CODES = [
  'D4E5-F678-90AB-CDEF-0123-4567-89AB-CDEF',
  'E5F6-7890-ABCD-EF01-2345-6789-ABCD-EF01',
  'F678-90AB-CDEF-0123-4567-89AB-CDEF-0123',
] as const;

/** TTW-089: raw reset tokens for the e2e user; keep in sync with tests/e2e/fixtures/identities.ts. */
const E2E_PASSWORD_RESET_TOKENS = [
  'e2e-reset-token-attempt-0',
  'e2e-reset-token-attempt-1',
  'e2e-reset-token-attempt-2',
];
const E2E_EXPIRED_PASSWORD_RESET_TOKEN = 'e2e-reset-token-expired';

/**
 * TTW-090: raw email-verification tokens, one per Playwright attempt (a verified user cannot be
 * verified again, so each attempt gets its own unverified customer). Keep in sync with
 * tests/e2e/fixtures/identities.ts.
 */
const E2E_UNVERIFIED_ATTEMPTS = [0, 1] as const;
const e2eVerificationToken = (attempt: number) =>
  `e2e-verify-token-attempt-${attempt}`;

const BULK_PRODUCT_COUNT = 22;

/** TTW-231: one customer per checkout journey that saves the address. */
const CHECKOUT_CUSTOMERS = [
  ['checkoutIdempotency', 'checkout-idempotency', '+2348000000014'],
  ['checkoutInstructions', 'checkout-instructions', '+2348000000015'],
  ['checkoutNote', 'checkout-note', '+2348000000016'],
  // TTW-058: orders saved designs, then checks out.
  ['designOrder', 'design-order', '+2348000000017'],
  // TTW-107: places an unpaid order, then cancels it.
  ['orderCancel', 'order-cancel', '+2348000000018'],
] as const;

/** An image layer as the Workshop saves it: the stable API path of a customer upload. */
function seedImageLayer(designAssetId: string) {
  const api = process.env.API_PUBLIC_URL ?? 'http://localhost:3001/v1';
  return {
    type: 'Image',
    src: `${api}/design-assets/${designAssetId}/file?variant=original`,
    data: { designAssetId },
  };
}

const IDS = {
  users: {
    adminPrimary: 'e2e-user-admin-primary',
    adminApprover: 'e2e-user-admin-approver',
    // TTW-317: holds the Admin manager role (no roles.manage), for the limited-admin journeys.
    adminManager: 'e2e-user-admin-manager',
    adminEnroll: 'e2e-user-admin-enroll',
    organizer: 'e2e-user-organizer',
    customer: 'e2e-user-customer',
    // TTW-089: dedicated to the password-reset journey, which changes the password.
    passwordReset: 'e2e-user-password-reset',
    // TTW-217: owns an address in the deactivated state (E2E_DORMANT_STATE).
    customerUndeliverable: 'e2e-user-customer-undeliverable',
    // TTW-217: owns an address in an active state, linked to a deactivated LGA.
    customerUndeliverableLga: 'e2e-user-customer-undeliverable-lga',
    // TTW-231: one customer per checkout journey that saves the address.
    checkoutIdempotency: 'e2e-user-checkout-idempotency',
    checkoutInstructions: 'e2e-user-checkout-instructions',
    checkoutNote: 'e2e-user-checkout-note',
    designOrder: 'e2e-user-design-order',
    orderCancel: 'e2e-user-order-cancel',
    // TTW-111: really suspended and reinstated by the admin journey; no other spec signs in as it.
    suspendable: 'e2e-user-suspendable',
    // TTW-342: really deleted and restored by the admin journey; no other spec signs in as it.
    deletable: 'e2e-user-deletable',
  },
  address: 'e2e-address-customer-main',
  addressUndeliverable: 'e2e-address-customer-undeliverable',
  addressUndeliverableLga: 'e2e-address-customer-undeliverable-lga',
  payoutProfile: 'e2e-payout-profile-organizer-default',
  categories: {
    apparel: 'e2e-category-apparel',
    accessories: 'e2e-category-accessories',
    bulk: 'e2e-category-bulk',
    fit: 'e2e-category-fit',
  },
  products: {
    tee: 'e2e-product-classic-tee',
    hoodie: 'e2e-product-campus-hoodie',
    fitTee: 'e2e-product-fit-tee',
  },
  productViews: {
    teeFront: 'e2e-product-view-tee-front',
    hoodieFront: 'e2e-product-view-hoodie-front',
    hoodieBack: 'e2e-product-view-hoodie-back',
  },
  options: {
    teeSize: 'e2e-option-tee-size',
    teeColor: 'e2e-option-tee-color',
    hoodieSize: 'e2e-option-hoodie-size',
    fitSize: 'e2e-option-fit-size',
    fitColor: 'e2e-option-fit-color',
    fitFit: 'e2e-option-fit-fit',
  },
  optionValues: {
    teeSizeM: 'e2e-option-value-tee-size-m',
    teeSizeL: 'e2e-option-value-tee-size-l',
    teeColorNavy: 'e2e-option-value-tee-color-navy',
    teeColorWhite: 'e2e-option-value-tee-color-white',
    hoodieSizeS: 'e2e-option-value-hoodie-size-s',
    hoodieSizeM: 'e2e-option-value-hoodie-size-m',
    fitSizeM: 'e2e-option-value-fit-size-m',
    fitColorBlack: 'e2e-option-value-fit-color-black',
    fitSlim: 'e2e-option-value-fit-slim',
    fitRegular: 'e2e-option-value-fit-regular',
  },
  variants: {
    teeNavyM: 'e2e-variant-tee-navy-m',
    teeWhiteL: 'e2e-variant-tee-white-l',
    hoodieBlackS: 'e2e-variant-hoodie-black-s',
    hoodieBlackM: 'e2e-variant-hoodie-black-m',
    fitSlim: 'e2e-variant-fit-slim',
    fitRegular: 'e2e-variant-fit-regular',
  },
  shipping: {
    fctZone: 'e2e-shipping-zone-fct',
    fctArea: 'e2e-shipping-zone-area-fct',
    fctRule: 'e2e-shipping-zone-rule-fct',
    fctRate: 'e2e-shipping-rate-fct',
    lagosZone: 'e2e-shipping-zone-lagos',
    lagosArea: 'e2e-shipping-zone-area-lagos',
    lagosRule: 'e2e-shipping-zone-rule-lagos-admin1',
    lagosRate: 'e2e-shipping-rate-lagos-standard',
  },
  campaigns: {
    active: 'e2e-campaign-campus-outreach',
    review: 'e2e-campaign-choir-fundraiser',
    /** TTW-141: ready to be ended, extended, paused and resumed by the lifecycle journeys. */
    lifecycle: 'e2e-campaign-lifecycle-drive',
  },
  mediaAssets: {
    pendingUpload: 'e2e-media-asset-pending-upload',
    flaggedUpload: 'e2e-media-asset-flagged-upload',
    // TTW-101: a private upload (like a real customer file) behind the frozen print design.
    printUpload: 'e2e-media-asset-print-upload',
  },
  mediaDerivatives: {
    pendingOriginal: 'e2e-media-derivative-pending-original',
    pendingDisplay: 'e2e-media-derivative-pending-display',
    pendingThumb: 'e2e-media-derivative-pending-thumb',
    flaggedOriginal: 'e2e-media-derivative-flagged-original',
    flaggedDisplay: 'e2e-media-derivative-flagged-display',
    flaggedThumb: 'e2e-media-derivative-flagged-thumb',
  },
  designAssets: {
    pendingUpload: 'e2e-design-asset-pending-upload',
    flaggedUpload: 'e2e-design-asset-flagged-upload',
    printUpload: 'e2e-design-asset-print-upload',
  },
  designs: {
    pending: 'e2e-design-pending-community-tee',
    flaggedCampaign: 'e2e-design-flagged-choir-hoodie',
    approvedLifecycle: 'e2e-design-approved-lifecycle-tee',
  },
  designViews: {
    pendingFront: 'e2e-design-view-pending-front',
    flaggedFront: 'e2e-design-view-flagged-front',
  },
  campaignProducts: {
    activeTee: 'e2e-campaign-product-campus-tee',
    reviewHoodie: 'e2e-campaign-product-choir-hoodie',
    lifecycleTee: 'e2e-campaign-product-lifecycle-tee',
  },
  orders: {
    pending: 'e2e-order-pending-payment',
    paidCampaign: 'e2e-order-paid-campaign',
    processing: 'e2e-order-processing',
    fulfilled: 'e2e-order-fulfilled',
    deliveredCampaign: 'e2e-order-delivered-campaign',
    cancelled: 'e2e-order-cancelled',
    refunded: 'e2e-order-refunded',
  },
  orderItems: {
    pending: 'e2e-order-item-pending',
    paidCampaign: 'e2e-order-item-paid-campaign',
    processing: 'e2e-order-item-processing',
    fulfilled: 'e2e-order-item-fulfilled',
    deliveredCampaign: 'e2e-order-item-delivered-campaign',
    cancelled: 'e2e-order-item-cancelled',
    refunded: 'e2e-order-item-refunded',
  },
  payments: {
    pending: 'e2e-payment-pending',
    paidCampaign: 'e2e-payment-paid-campaign',
    processing: 'e2e-payment-processing',
    fulfilled: 'e2e-payment-fulfilled',
    deliveredCampaign: 'e2e-payment-delivered-campaign',
    cancelled: 'e2e-payment-cancelled',
    refunded: 'e2e-payment-refunded',
  },
  refunds: {
    refunded: 'e2e-refund-refunded-order',
  },
  payoutRuns: {
    pendingApproval: 'e2e-payout-run-pending-approval',
    completed: 'e2e-payout-run-completed',
  },
  /** TTW-110: failed e-mails the admin can acknowledge and resend. */
  failedEmails: {
    open: 'e2e-failed-email-open',
    acknowledged: 'e2e-failed-email-acknowledged',
    bulkA: 'e2e-failed-email-bulk-a',
    bulkB: 'e2e-failed-email-bulk-b',
  },
  payouts: {
    pendingApproval: 'e2e-payout-pending-approval',
    succeeded: 'e2e-payout-succeeded',
    failed: 'e2e-payout-failed',
    manualAdjustment: 'e2e-payout-manual-adjustment',
  },
  ledgerEntries: {
    settledPaidCampaign: 'e2e-ledger-payment-paid-campaign',
    settledDeliveredCampaign: 'e2e-ledger-payment-delivered-campaign',
    payoutSucceeded: 'e2e-ledger-payout-succeeded',
    payoutReservedFailed: 'e2e-ledger-payout-failed-reserved',
    payoutFailedRelease: 'e2e-ledger-payout-failed-release',
  },
} as const;

function daysAgo(days: number): Date {
  const value = new Date();
  value.setDate(value.getDate() - days);
  return value;
}

function daysFromNow(days: number): Date {
  const value = new Date();
  value.setDate(value.getDate() + days);
  return value;
}

function toAmount(amount: number): string {
  return amount.toFixed(2);
}

function variantSnapshot(
  option: string,
  optionCode: string,
  value: string,
  valueCode: string,
) {
  return [{ option, optionCode, value, valueCode }];
}

function placeholderImage(
  size: string,
  label: string,
  bg = 'e5e7eb',
  fg = '111827',
) {
  return `https://placehold.co/${size}/${bg}/${fg}.png?text=${encodeURIComponent(label)}`;
}

async function main() {
  const context = createPrismaScriptContext();
  const { prisma, databaseUrl } = context;
  const hashedPassword = await bcrypt.hash(FIXTURE_PASSWORD, 10);

  assertTestDatabase(databaseUrl);

  try {
    await clearFixtureData(prisma);

    await prisma.geoState.upsert({
      where: { code: 'LA' },
      update: { name: 'Lagos', isActive: true },
      create: { code: 'LA', name: 'Lagos', isActive: true },
    });
    // TTW-341: a second delivered state, so the fundraiser checkout can switch
    // between two states (its zone is created below). Same name as prisma/seed.ts.
    await prisma.geoState.upsert({
      where: { code: 'FC' },
      update: { isActive: true },
      create: {
        code: 'FC',
        name: 'Abuja Federal Capital Territory',
        isActive: true,
      },
    });
    // TTW-086 / TTW-341: a real state with no shipping zone. The checkout coverage
    // spec alone covers it with a throwaway zone, then removes it, to get the "not
    // covered" refusal. Same code and name as prisma/seed.ts.
    await prisma.geoState.upsert({
      where: { code: 'ZA' },
      update: { name: 'Zamfara', isActive: true },
      create: { code: 'ZA', name: 'Zamfara', isActive: true },
    });
    // TTW-097: a state no zone and no other spec uses, so the shipping
    // corrections spec can make it the only coverage of a zone and see the
    // warning. Same code and name as prisma/seed.ts.
    await prisma.geoState.upsert({
      where: { code: 'KE' },
      update: { name: 'Kebbi', isActive: true },
      create: { code: 'KE', name: 'Kebbi', isActive: true },
    });
    // TTW-098: a state of its own, so the shipping brackets spec can cover it with
    // a throwaway zone and quote a shopper's address there. Same code and name as
    // prisma/seed.ts.
    await prisma.geoState.upsert({
      where: { code: 'YO' },
      update: { name: 'Yobe', isActive: true },
      create: { code: 'YO', name: 'Yobe', isActive: true },
    });
    // TTW-341: an address in a state that has LGAs needs one (TTW-221).
    await prisma.geoLga.upsert({
      where: { stateCode_name: { stateCode: 'YO', name: 'Damaturu' } },
      update: { isActive: true },
      create: { stateCode: 'YO', name: 'Damaturu', isActive: true },
    });
    // TTW-153: a state of its own, with no LGAs, so the delivery options journey can
    // cover it with a throwaway zone that offers two service levels. Same code and
    // name as prisma/seed.ts.
    await prisma.geoState.upsert({
      where: { code: 'GO' },
      update: { name: 'Gombe', isActive: true },
      create: { code: 'GO', name: 'Gombe', isActive: true },
    });
    // TTW-242: a state of its own with two active LGAs, so the "one place, one
    // zone" journey can hold the state in one zone and make an LGA exception in
    // another. Same code and name as prisma/seed.ts; the LGA names are matched by
    // that spec.
    await prisma.geoState.upsert({
      where: { code: 'EB' },
      update: { name: 'Ebonyi', isActive: true },
      create: { code: 'EB', name: 'Ebonyi', isActive: true },
    });
    for (const name of ['E2E Exception LGA One', 'E2E Exception LGA Two']) {
      await prisma.geoLga.upsert({
        where: { stateCode_name: { stateCode: 'EB', name } },
        update: { isActive: true },
        create: { stateCode: 'EB', name, isActive: true },
      });
    }
    await prisma.geoLga.upsert({
      where: {
        stateCode_name: {
          stateCode: 'LA',
          name: 'Ikeja',
        },
      },
      update: { isActive: true },
      create: {
        stateCode: 'LA',
        name: 'Ikeja',
        isActive: true,
      },
    });

    // TTW-209: one deactivated state and one deactivated LGA for the admin zone
    // area picker spec (TTW-201). Both are inactive, so the public geo lists
    // (which only return active rows) never show them. No admin route
    // deactivates a state, so the data has to come from here. Names are matched
    // by that spec; changing them means updating it.
    await prisma.geoState.upsert({
      where: { code: E2E_DORMANT_STATE.code },
      update: { name: E2E_DORMANT_STATE.name, isActive: false },
      create: { ...E2E_DORMANT_STATE, isActive: false },
    });
    await prisma.geoLga.upsert({
      where: {
        stateCode_name: { stateCode: 'LA', name: E2E_DORMANT_LGA_NAME },
      },
      update: { isActive: false },
      create: { stateCode: 'LA', name: E2E_DORMANT_LGA_NAME, isActive: false },
    });

    // TTW-209: one reconciliation finding for the admin findings contract spec.
    // The run is INCOMPLETE and the finding RESOLVED on purpose: analytics reads
    // the last COMPLETED run and the OPEN/ACKNOWLEDGED findings, so this row
    // changes no dashboard figure. `evidence` is raw data the admin list must
    // never return. Values are matched by tests/e2e/journeys/reconciliation.smoke.spec.ts.
    await prisma.reconciliationRun.create({
      data: {
        id: 'e2e-reconciliation-run',
        kind: 'TARGETED',
        status: 'INCOMPLETE',
        windowKey: 'targeted:e2e-contract',
        cutoffAt: daysAgo(1),
        findings: {
          create: {
            id: 'e2e-reconciliation-finding-campaign',
            domain: 'CAMPAIGN',
            outcome: 'MISMATCH',
            severity: 'CRITICAL',
            status: 'RESOLVED',
            fingerprint: 'e2e:campaign:contract',
            leftLabel: 'campaign.currentAmount',
            leftValue: '100',
            rightLabel: 'ledger',
            rightValue: '50',
            sourceIds: { campaignId: IDS.campaigns.active, note: 'not an id' },
            evidence: { rawProviderPayload: 'e2e-secret-payload' },
          },
        },
      },
    });

    await seedE2eSiteSettings(prisma);

    await prisma.shippingZone.create({
      data: {
        id: IDS.shipping.lagosZone,
        name: 'Lagos Mainland',
        isActive: true,
      },
    });
    await prisma.shippingZoneArea.create({
      data: {
        id: IDS.shipping.lagosArea,
        zoneId: IDS.shipping.lagosZone,
        stateCode: 'LA',
      },
    });
    await prisma.shippingZoneRule.create({
      data: {
        id: IDS.shipping.lagosRule,
        zoneId: IDS.shipping.lagosZone,
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'LA',
        priority: 100,
        isActive: true,
      },
    });
    await prisma.shippingRate.create({
      data: {
        id: IDS.shipping.lagosRate,
        zoneId: IDS.shipping.lagosZone,
        provider: ShippingRateProvider.INTERNAL,
        serviceLevel: 'STANDARD',
        currency: CurrencyCode.NGN,
        flatFee: toAmount(2000),
        priority: 100,
        isActive: true,
        minDeliveryDays: 2,
        maxDeliveryDays: 4,
      },
    });

    // TTW-341: the Federal Capital Territory is delivered too.
    await prisma.shippingZone.create({
      data: { id: IDS.shipping.fctZone, name: 'Abuja FCT', isActive: true },
    });
    await prisma.shippingZoneArea.create({
      data: {
        id: IDS.shipping.fctArea,
        zoneId: IDS.shipping.fctZone,
        stateCode: 'FC',
      },
    });
    await prisma.shippingZoneRule.create({
      data: {
        id: IDS.shipping.fctRule,
        zoneId: IDS.shipping.fctZone,
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'FC',
        priority: 100,
        isActive: true,
      },
    });
    await prisma.shippingRate.create({
      data: {
        id: IDS.shipping.fctRate,
        zoneId: IDS.shipping.fctZone,
        provider: ShippingRateProvider.INTERNAL,
        serviceLevel: 'STANDARD',
        currency: CurrencyCode.NGN,
        flatFee: toAmount(2500),
        priority: 100,
        isActive: true,
        minDeliveryDays: 2,
        maxDeliveryDays: 4,
      },
    });

    await prisma.user.createMany({
      data: [
        {
          id: IDS.users.adminPrimary,
          email: 'admin.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.ADMIN,
          adminRoleId: SUPER_ADMIN_ROLE_ID,
          status: UserStatus.ACTIVE,
          firstName: 'Ada',
          lastName: 'Admin',
          phone: '+2348000000001',
          emailVerifiedAt: daysAgo(14),
        },
        {
          id: IDS.users.adminApprover,
          email: 'approver.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.ADMIN,
          adminRoleId: SUPER_ADMIN_ROLE_ID,
          status: UserStatus.ACTIVE,
          firstName: 'Amaka',
          lastName: 'Approver',
          phone: '+2348000000002',
          emailVerifiedAt: daysAgo(14),
        },
        {
          id: IDS.users.adminManager,
          email: 'manager.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.ADMIN,
          adminRoleId: ADMIN_MANAGER_ROLE_ID,
          status: UserStatus.ACTIVE,
          firstName: 'Mara',
          lastName: 'Manager',
          phone: '+2348000000012',
          emailVerifiedAt: daysAgo(14),
        },
        {
          // No MFA credential — Playwright enrollment UI smoke (TTW-023).
          id: IDS.users.adminEnroll,
          email: 'admin.enroll.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.ADMIN,
          adminRoleId: SUPER_ADMIN_ROLE_ID,
          status: UserStatus.ACTIVE,
          firstName: 'Efe',
          lastName: 'Enroll',
          phone: '+2348000000005',
          emailVerifiedAt: daysAgo(14),
        },
        {
          id: IDS.users.organizer,
          email: 'organizer.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.ORGANIZER,
          status: UserStatus.ACTIVE,
          firstName: 'Tobi',
          lastName: 'Organizer',
          phone: '+2348000000003',
          emailVerifiedAt: daysAgo(12),
        },
        {
          id: IDS.users.customer,
          email: 'customer.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Kemi',
          lastName: 'Customer',
          phone: '+2348000000004',
          emailVerifiedAt: daysAgo(10),
        },
        {
          id: IDS.users.passwordReset,
          email: 'reset.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Rita',
          lastName: 'Reset',
          phone: '+2348000000006',
          emailVerifiedAt: daysAgo(10),
        },
        // TTW-090: customers whose email is not verified yet, one per Playwright attempt.
        ...E2E_UNVERIFIED_ATTEMPTS.map((attempt) => ({
          id: `e2e-user-unverified-${attempt}`,
          email: `unverified.${attempt}.e2e@tamiym.test`,
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Una',
          lastName: `Unverified${attempt}`,
          phone: `+234800000001${attempt}`,
          emailVerifiedAt: null,
        })),
        {
          // TTW-217: a customer whose only address is in a state we no longer
          // deliver to, so checkout can show the refusal. Kept apart from the
          // main customer: specs share that one's address and run in parallel.
          id: IDS.users.customerUndeliverable,
          email: 'undeliverable.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Uche',
          lastName: 'Undeliverable',
          phone: '+2348000000008',
          emailVerifiedAt: daysAgo(10),
        },
        {
          // TTW-217: same idea for a deactivated LGA in an active state.
          id: IDS.users.customerUndeliverableLga,
          email: 'undeliverable-lga.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Lola',
          lastName: 'Undeliverable',
          phone: '+2348000000009',
          emailVerifiedAt: daysAgo(10),
        },
        {
          id: IDS.users.suspendable,
          email: 'suspendable.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Sade',
          lastName: 'Suspendable',
          phone: '+2348000000020',
          emailVerifiedAt: daysAgo(10),
        },
        {
          id: IDS.users.deletable,
          email: 'deletable.e2e@tamiym.test',
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Dele',
          lastName: 'Deletable',
          phone: '+2348000000021',
          emailVerifiedAt: daysAgo(10),
        },
        ...CHECKOUT_CUSTOMERS.map(([key, emailName, phone]) => ({
          // TTW-231: same profile as the main customer, own address.
          id: IDS.users[key],
          email: `${emailName}.e2e@tamiym.test`,
          passwordHash: hashedPassword,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          firstName: 'Kemi',
          lastName: 'Checkout',
          phone,
          emailVerifiedAt: daysAgo(10),
        })),
      ],
    });

    // TTW-089: the API stores only sha256(token) (TTW-083), so Playwright cannot read an
    // emailed link. Seed known raw tokens instead (keep in sync with
    // tests/e2e/fixtures/identities.ts): one valid per Playwright attempt, one expired.
    const sha256 = (value: string) =>
      createHash('sha256').update(value, 'utf8').digest('hex');
    await prisma.authToken.createMany({
      data: [
        ...E2E_PASSWORD_RESET_TOKENS.map((token) => ({
          userId: IDS.users.passwordReset,
          tokenHash: sha256(token),
          tokenType: TokenType.PASSWORD_RESET,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        })),
        ...E2E_UNVERIFIED_ATTEMPTS.map((attempt) => ({
          userId: `e2e-user-unverified-${attempt}`,
          tokenHash: sha256(e2eVerificationToken(attempt)),
          tokenType: TokenType.EMAIL_VERIFICATION,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        })),
        {
          userId: IDS.users.passwordReset,
          tokenHash: sha256(E2E_EXPIRED_PASSWORD_RESET_TOKEN),
          tokenType: TokenType.PASSWORD_RESET,
          expiresAt: new Date(Date.now() - 60 * 60 * 1000),
        },
      ],
    });

    // Pre-enroll primary/approver MFA so Playwright can challenge with a known TOTP.
    // Leave adminEnroll without credentials for enrollment UI coverage.
    const mfaKey = decodeMfaEncryptionKey(process.env.MFA_TOTP_ENCRYPTION_KEY);
    const encryptedTotp = encryptTotpSecret(E2E_ADMIN_TOTP_SECRET, mfaKey);
    const adminIds = [
      IDS.users.adminPrimary,
      IDS.users.adminApprover,
      IDS.users.adminManager,
    ];
    for (const userId of adminIds) {
      await prisma.adminMfaCredential.create({
        data: {
          userId,
          secretCiphertext: encryptedTotp.ciphertext,
          secretNonce: encryptedTotp.nonce,
          keyVersion: MFA_TOTP_KEY_VERSION,
          enabledAt: daysAgo(7),
        },
      });
      const recoveryCodes =
        userId === IDS.users.adminPrimary
          ? [...E2E_ADMIN_RECOVERY_CODES, ...generateRecoveryCodes(7)]
          : userId === IDS.users.adminApprover
            ? [...E2E_APPROVER_RECOVERY_CODES, ...generateRecoveryCodes(7)]
            : generateRecoveryCodes(7);
      await prisma.adminMfaRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId,
          codeHash: hashRecoveryCode(code),
        })),
      });
    }

    // TTW-141: the organiser has accepted the current terms, which campaign activation and resume require.
    await prisma.organizerApplication.create({
      data: {
        userId: IDS.users.organizer,
        organisationName: 'E2E Organiser',
        intendedUse: 'Fundraising campaigns for the e2e suite.',
        termsVersion: ORGANIZER_TERMS_VERSION,
        termsAcceptedAt: new Date(),
        status: 'APPROVED',
        policyVersion: ORGANIZER_ONBOARDING_POLICY_VERSION,
      },
    });

    await prisma.userPayoutProfile.create({
      data: {
        id: IDS.payoutProfile,
        userId: IDS.users.organizer,
        label: 'Default settlement account',
        bankName: 'Guaranty Trust Bank',
        bankCode: '058',
        accountName: 'Tobi Organizer',
        accountNumber: '0123456789',
        recipientCode: 'RCP_e2e_organizer',
        isDefault: true,
      },
    });

    // TTW-141: a verified destination of its own for the lifecycle campaign, so the default profile
    // other specs rely on stays untouched.
    await prisma.userPayoutProfile.create({
      data: {
        id: 'e2e-payout-profile-organizer-verified',
        userId: IDS.users.organizer,
        label: 'Verified settlement account',
        bankName: 'Access Bank',
        bankCode: '044',
        accountName: 'Tobi Organizer',
        accountNumber: '0987654321',
        recipientCode: 'RCP_e2e_organizer_verified',
        isDefault: false,
        status: 'VERIFIED',
        bankResolutionStatus: 'RESOLVED',
        verifiedAt: new Date(),
      },
    });

    // TTW-221: Lagos has LGAs, so the customer's address carries one (Ikeja).
    const ikeja = await prisma.geoLga.findUniqueOrThrow({
      where: { stateCode_name: { stateCode: 'LA', name: 'Ikeja' } },
    });
    await prisma.address.create({
      data: {
        id: IDS.address,
        userId: IDS.users.customer,
        recipientName: 'Kemi Customer',
        phone: '+2348000000004',
        addressLine1: '12 Allen Avenue',
        city: 'Ikeja',
        state: 'Lagos',
        stateCode: 'LA',
        lgaId: ikeja.id,
        country: 'Nigeria',
        countryCode: 'NG',
        isDefault: true,
      },
    });

    // TTW-090: each unverified customer has a deliverable address, so checkout reaches the
    // order step (where the API refuses until the email is verified).
    for (const attempt of E2E_UNVERIFIED_ATTEMPTS) {
      await prisma.address.create({
        data: {
          id: `e2e-address-unverified-${attempt}`,
          userId: `e2e-user-unverified-${attempt}`,
          recipientName: `Una Unverified${attempt}`,
          phone: `+234800000001${attempt}`,
          addressLine1: '5 Verify Close',
          city: 'Ikeja',
          state: 'Lagos',
          stateCode: 'LA',
          lgaId: ikeja.id,
          country: 'Nigeria',
          countryCode: 'NG',
          isDefault: true,
        },
      });
    }

    // TTW-231: the checkout journeys each save their own address copy.
    for (const [key, , phone] of CHECKOUT_CUSTOMERS) {
      await prisma.address.create({
        data: {
          id: `e2e-address-${IDS.users[key].replace('e2e-user-', '')}`,
          userId: IDS.users[key],
          recipientName: 'Kemi Checkout',
          phone,
          addressLine1: '12 Allen Avenue',
          city: 'Ikeja',
          state: 'Lagos',
          stateCode: 'LA',
          lgaId: ikeja.id,
          country: 'Nigeria',
          countryCode: 'NG',
          isDefault: true,
        },
      });
    }

    // TTW-217: saved while the state was active, deactivated since (the state
    // is seeded inactive above; no admin route deactivates a state).
    await prisma.address.create({
      data: {
        id: IDS.addressUndeliverable,
        userId: IDS.users.customerUndeliverable,
        recipientName: 'Uche Undeliverable',
        phone: '+2348000000008',
        addressLine1: '3 Retired Road',
        city: 'Ikeja',
        state: E2E_DORMANT_STATE.name,
        stateCode: E2E_DORMANT_STATE.code,
        country: 'Nigeria',
        countryCode: 'NG',
        isDefault: true,
      },
    });

    // TTW-217: saved while the LGA was active, deactivated since (seeded
    // inactive above). The state, Lagos, is active.
    const dormantLga = await prisma.geoLga.findUniqueOrThrow({
      where: {
        stateCode_name: { stateCode: 'LA', name: E2E_DORMANT_LGA_NAME },
      },
    });
    await prisma.address.create({
      data: {
        id: IDS.addressUndeliverableLga,
        userId: IDS.users.customerUndeliverableLga,
        recipientName: 'Lola Undeliverable',
        phone: '+2348000000009',
        addressLine1: '5 Retired Close',
        city: 'Ikeja',
        state: 'Lagos',
        stateCode: 'LA',
        lgaId: dormantLga.id,
        country: 'Nigeria',
        countryCode: 'NG',
        isDefault: true,
      },
    });

    await prisma.category.createMany({
      data: [
        {
          id: IDS.categories.apparel,
          name: 'Apparel',
          slug: 'apparel-e2e',
          description: 'E2E apparel fixtures',
        },
        {
          id: IDS.categories.accessories,
          name: 'Accessories',
          slug: 'accessories-e2e',
          description: 'E2E accessories fixtures',
        },
        {
          id: IDS.categories.bulk,
          name: 'Bulk Catalogue',
          slug: 'bulk-catalogue-e2e',
          description: 'TTW-093: more products than one catalogue page',
        },
      ],
    });

    await prisma.product.createMany({
      data: [
        {
          id: IDS.products.tee,
          categoryId: IDS.categories.apparel,
          name: 'Classic Tee',
          slug: 'classic-tee-e2e',
          description: 'Soft cotton crew-neck tee for test flows.',
          status: ProductStatus.ACTIVE,
          weightGrams: 220,
          // TTW-267: one fixture per catalogue badge.
          isBestSeller: true,
        },
        {
          id: IDS.products.hoodie,
          categoryId: IDS.categories.apparel,
          name: 'Campus Hoodie',
          slug: 'campus-hoodie-e2e',
          description: 'Heavyweight hoodie used in richer e2e data.',
          status: ProductStatus.ACTIVE,
          weightGrams: 640,
          expressProduction: true,
        },
        // TTW-093: 22 products in one category, so the customer catalogue needs a
        // second page (page size 12) and "All" holds more than the API default of 20.
        // Dated well before the other fixtures so they stay at the front of the list.
        ...Array.from({ length: BULK_PRODUCT_COUNT }, (_, index) => ({
          id: `e2e-product-bulk-${String(index + 1).padStart(2, '0')}`,
          categoryId: IDS.categories.bulk,
          name: `Bulk Item ${String(index + 1).padStart(2, '0')}`,
          slug: `bulk-item-${String(index + 1).padStart(2, '0')}-e2e`,
          description: 'Pagination fixture.',
          status: ProductStatus.ACTIVE,
          weightGrams: 100,
          createdAt: new Date(Date.UTC(2020, 0, 1, 0, index)),
        })),
      ],
    });

    await prisma.productView.createMany({
      data: [
        {
          id: IDS.productViews.teeFront,
          productId: IDS.products.tee,
          key: 'front',
          displayName: 'Front',
          sortOrder: 0,
          isDesignable: true,
          isDefault: true,
        },
        {
          id: IDS.productViews.hoodieFront,
          productId: IDS.products.hoodie,
          key: 'front',
          displayName: 'Front',
          sortOrder: 0,
          isDesignable: true,
          isDefault: true,
        },
        // TTW-284: a second side, with no photo and no print area, to switch to.
        {
          id: IDS.productViews.hoodieBack,
          productId: IDS.products.hoodie,
          key: 'back',
          displayName: 'Back',
          sortOrder: 1,
          isDesignable: true,
          isDefault: false,
        },
      ],
    });

    // TTW-105: the Campus Hoodie front has a product photo (a workshop template layer), so
    // the editor test can see it behind the canvas. A 60 x 60 px grey PNG (144 bytes) as a data URL keeps the
    // fixture free of any network or storage dependency (opaque, so the test can tell it is drawn).
    const hoodiePhoto =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADwAAAA8CAYAAAA6/NlyAAAAV0lEQVR42u3PQQEAMAgEIF3/YNdKM+wtNKCTTB3y6hhhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYeE/Cx7aA88h5tqzAAAAAElFTkSuQmCC';
    await prisma.mediaAsset.create({
      data: {
        id: 'e2e-media-asset-hoodie-photo',
        sourceType: MediaSourceType.UPLOAD,
        status: MediaAssetStatus.READY,
        scanStatus: VirusScanStatus.CLEAN,
        moderationStatus: ModerationStatus.APPROVED,
        originalKey: 'e2e/media/hoodie-photo/original.png',
        originalUrl: hoodiePhoto,
        originalMime: 'image/png',
        originalBytes: 144,
        originalWidth: 60,
        originalHeight: 60,
        checksum: 'checksum-e2e-hoodie-photo',
        derivatives: {
          create: {
            id: 'e2e-media-derivative-hoodie-photo-display',
            type: MediaDerivativeType.DISPLAY,
            key: 'e2e/media/hoodie-photo/display.png',
            url: hoodiePhoto,
            mimeType: 'image/png',
            sizeBytes: 144,
            width: 60,
            height: 60,
          },
        },
      },
    });
    await prisma.productImage.create({
      data: {
        id: 'e2e-product-image-hoodie-photo',
        productId: IDS.products.hoodie,
        mediaAssetId: 'e2e-media-asset-hoodie-photo',
        altText: 'Campus Hoodie photo',
        templateLayers: {
          create: {
            id: 'e2e-template-layer-hoodie-front-photo',
            productId: IDS.products.hoodie,
            productViewId: IDS.productViews.hoodieFront,
            key: 'photo',
            displayName: 'Product photo',
            layerType: 'BASE',
            zIndex: 0,
          },
        },
      },
    });
    // TTW-359: the hoodie photo is also the product's THUMBNAIL, so the admin campaign page (the
    // Choir Fundraiser offer) shows a real product picture. The tee stays photoless on purpose
    // (customer spec TTW-280).
    await prisma.productImageRole.create({
      data: {
        productId: IDS.products.hoodie,
        imageId: 'e2e-product-image-hoodie-photo',
        role: 'THUMBNAIL',
      },
    });

    // TTW-283: the hoodie front also has a print area. The photo must stay visible around it, and
    // a design must still save.
    await prisma.printArea.create({
      data: {
        id: 'e2e-print-area-hoodie-front',
        productId: IDS.products.hoodie,
        productViewId: IDS.productViews.hoodieFront,
        x: 0.2,
        y: 0.25,
        width: 0.6,
        height: 0.5,
      },
    });

    await prisma.productOption.createMany({
      data: [
        {
          id: IDS.options.teeSize,
          productId: IDS.products.tee,
          code: 'size',
          name: 'Size',
          sortOrder: 0,
        },
        {
          id: IDS.options.teeColor,
          productId: IDS.products.tee,
          code: 'color',
          name: 'Color',
          sortOrder: 1,
        },
        {
          id: IDS.options.hoodieSize,
          productId: IDS.products.hoodie,
          code: 'size',
          name: 'Size',
          sortOrder: 0,
        },
      ],
    });

    await prisma.productOptionValue.createMany({
      data: [
        {
          id: IDS.optionValues.teeSizeM,
          optionId: IDS.options.teeSize,
          valueCode: 'M',
          displayName: 'Medium',
          sortOrder: 0,
        },
        {
          id: IDS.optionValues.teeSizeL,
          optionId: IDS.options.teeSize,
          valueCode: 'L',
          displayName: 'Large',
          sortOrder: 1,
        },
        {
          id: IDS.optionValues.teeColorNavy,
          optionId: IDS.options.teeColor,
          valueCode: 'NAVY',
          displayName: 'Navy',
          metadata: { hex: '#1f3c88' },
          sortOrder: 0,
        },
        {
          id: IDS.optionValues.teeColorWhite,
          optionId: IDS.options.teeColor,
          valueCode: 'WHITE',
          displayName: 'White',
          metadata: { hex: '#ffffff' },
          sortOrder: 1,
        },
        {
          id: IDS.optionValues.hoodieSizeS,
          optionId: IDS.options.hoodieSize,
          valueCode: 'S',
          displayName: 'Small',
          sortOrder: 0,
        },
        {
          id: IDS.optionValues.hoodieSizeM,
          optionId: IDS.options.hoodieSize,
          valueCode: 'M',
          displayName: 'Medium',
          sortOrder: 1,
        },
      ],
    });

    await prisma.productVariant.createMany({
      data: [
        {
          id: IDS.variants.teeNavyM,
          productId: IDS.products.tee,
          name: 'Medium / Navy',
          sku: 'E2E-TEE-M-NAVY',
          isAvailable: true,
        },
        {
          id: IDS.variants.teeWhiteL,
          productId: IDS.products.tee,
          name: 'Large / White',
          sku: 'E2E-TEE-L-WHITE',
          isAvailable: true,
        },
        {
          id: IDS.variants.hoodieBlackS,
          productId: IDS.products.hoodie,
          name: 'Small / Black',
          sku: 'E2E-HOODIE-S-BLACK',
          isAvailable: true,
        },
        {
          id: IDS.variants.hoodieBlackM,
          productId: IDS.products.hoodie,
          name: 'Medium / Black',
          sku: 'E2E-HOODIE-M-BLACK',
          isAvailable: true,
        },
      ],
    });

    await prisma.variantOptionValue.createMany({
      data: [
        {
          variantId: IDS.variants.teeNavyM,
          optionId: IDS.options.teeSize,
          optionValueId: IDS.optionValues.teeSizeM,
        },
        {
          variantId: IDS.variants.teeNavyM,
          optionId: IDS.options.teeColor,
          optionValueId: IDS.optionValues.teeColorNavy,
        },
        {
          variantId: IDS.variants.teeWhiteL,
          optionId: IDS.options.teeSize,
          optionValueId: IDS.optionValues.teeSizeL,
        },
        {
          variantId: IDS.variants.teeWhiteL,
          optionId: IDS.options.teeColor,
          optionValueId: IDS.optionValues.teeColorWhite,
        },
        {
          variantId: IDS.variants.hoodieBlackS,
          optionId: IDS.options.hoodieSize,
          optionValueId: IDS.optionValues.hoodieSizeS,
        },
        {
          variantId: IDS.variants.hoodieBlackM,
          optionId: IDS.options.hoodieSize,
          optionValueId: IDS.optionValues.hoodieSizeM,
        },
      ],
    });

    await prisma.inventoryItem.createMany({
      data: [
        {
          variantId: IDS.variants.teeNavyM,
          stockOnHand: 50,
          reserved: 1,
          trackInventory: true,
          lowStockThreshold: 5,
        },
        {
          variantId: IDS.variants.teeWhiteL,
          stockOnHand: 25,
          reserved: 0,
          trackInventory: true,
          lowStockThreshold: 5,
        },
        {
          variantId: IDS.variants.hoodieBlackS,
          stockOnHand: 12,
          reserved: 0,
          trackInventory: true,
          lowStockThreshold: 3,
        },
        {
          variantId: IDS.variants.hoodieBlackM,
          stockOnHand: 8,
          reserved: 0,
          trackInventory: true,
          lowStockThreshold: 3,
        },
      ],
    });

    await prisma.productPrice.createMany({
      data: [
        {
          id: 'e2e-product-price-tee',
          productId: IDS.products.tee,
          currency: CurrencyCode.NGN,
          amount: toAmount(6500),
        },
        {
          id: 'e2e-product-price-hoodie',
          productId: IDS.products.hoodie,
          currency: CurrencyCode.NGN,
          amount: toAmount(12000),
        },
      ],
    });

    await prisma.variantPrice.createMany({
      data: [
        {
          id: 'e2e-variant-price-tee-navy-m',
          variantId: IDS.variants.teeNavyM,
          currency: CurrencyCode.NGN,
          amount: toAmount(6500),
        },
        {
          id: 'e2e-variant-price-tee-white-l',
          variantId: IDS.variants.teeWhiteL,
          currency: CurrencyCode.NGN,
          amount: toAmount(7000),
        },
        {
          id: 'e2e-variant-price-hoodie-black-s',
          variantId: IDS.variants.hoodieBlackS,
          currency: CurrencyCode.NGN,
          amount: toAmount(12000),
        },
        {
          id: 'e2e-variant-price-hoodie-black-m',
          variantId: IDS.variants.hoodieBlackM,
          currency: CurrencyCode.NGN,
          amount: toAmount(13000),
        },
      ],
    });

    // TTW-297: a product with a third option (Fit) besides size and colour, in a category of its
    // own so that no other fixture's category, related products or counts change. Dated before
    // every other product so that it comes last in the list ("Bulk Item 01" stays on page 2).
    await prisma.category.create({
      data: {
        id: IDS.categories.fit,
        name: 'Fit Fixtures',
        slug: 'fit-fixtures-e2e',
        description: 'TTW-297: a product with a third option',
      },
    });
    await prisma.product.create({
      data: {
        id: IDS.products.fitTee,
        categoryId: IDS.categories.fit,
        name: 'Fit Tee',
        slug: 'fit-tee-e2e',
        description: 'A tee sold in two fits, for the third-option journey.',
        status: ProductStatus.ACTIVE,
        weightGrams: 200,
        createdAt: new Date(Date.UTC(2019, 11, 31)),
      },
    });
    await prisma.productOption.createMany({
      data: [
        {
          id: IDS.options.fitSize,
          productId: IDS.products.fitTee,
          code: 'size',
          name: 'Size',
          sortOrder: 0,
        },
        {
          id: IDS.options.fitColor,
          productId: IDS.products.fitTee,
          code: 'color',
          name: 'Color',
          sortOrder: 1,
        },
        {
          id: IDS.options.fitFit,
          productId: IDS.products.fitTee,
          code: 'fit',
          name: 'Fit',
          sortOrder: 2,
        },
      ],
    });
    await prisma.productOptionValue.createMany({
      data: [
        {
          id: IDS.optionValues.fitSizeM,
          optionId: IDS.options.fitSize,
          valueCode: 'M',
          displayName: 'Medium',
          sortOrder: 0,
        },
        {
          id: IDS.optionValues.fitColorBlack,
          optionId: IDS.options.fitColor,
          valueCode: 'BLACK',
          displayName: 'Black',
          metadata: { hex: '#111111' },
          sortOrder: 0,
        },
        {
          id: IDS.optionValues.fitSlim,
          optionId: IDS.options.fitFit,
          valueCode: 'SLIM',
          displayName: 'Slim',
          sortOrder: 0,
        },
        {
          id: IDS.optionValues.fitRegular,
          optionId: IDS.options.fitFit,
          valueCode: 'REGULAR',
          displayName: 'Regular',
          sortOrder: 1,
        },
      ],
    });
    await prisma.productVariant.createMany({
      data: [
        {
          id: IDS.variants.fitSlim,
          productId: IDS.products.fitTee,
          name: 'Medium / Black / Slim',
          sku: 'E2E-FIT-M-BLACK-SLIM',
          isAvailable: true,
        },
        {
          id: IDS.variants.fitRegular,
          productId: IDS.products.fitTee,
          name: 'Medium / Black / Regular',
          sku: 'E2E-FIT-M-BLACK-REGULAR',
          isAvailable: true,
        },
      ],
    });
    await prisma.variantOptionValue.createMany({
      data: [
        {
          variantId: IDS.variants.fitSlim,
          optionId: IDS.options.fitSize,
          optionValueId: IDS.optionValues.fitSizeM,
        },
        {
          variantId: IDS.variants.fitSlim,
          optionId: IDS.options.fitColor,
          optionValueId: IDS.optionValues.fitColorBlack,
        },
        {
          variantId: IDS.variants.fitSlim,
          optionId: IDS.options.fitFit,
          optionValueId: IDS.optionValues.fitSlim,
        },
        {
          variantId: IDS.variants.fitRegular,
          optionId: IDS.options.fitSize,
          optionValueId: IDS.optionValues.fitSizeM,
        },
        {
          variantId: IDS.variants.fitRegular,
          optionId: IDS.options.fitColor,
          optionValueId: IDS.optionValues.fitColorBlack,
        },
        {
          variantId: IDS.variants.fitRegular,
          optionId: IDS.options.fitFit,
          optionValueId: IDS.optionValues.fitRegular,
        },
      ],
    });
    await prisma.inventoryItem.createMany({
      data: [
        {
          variantId: IDS.variants.fitSlim,
          stockOnHand: 20,
          reserved: 0,
          trackInventory: true,
          lowStockThreshold: 3,
        },
        {
          variantId: IDS.variants.fitRegular,
          stockOnHand: 20,
          reserved: 0,
          trackInventory: true,
          lowStockThreshold: 3,
        },
      ],
    });
    await prisma.productPrice.create({
      data: {
        id: 'e2e-product-price-fit-tee',
        productId: IDS.products.fitTee,
        currency: CurrencyCode.NGN,
        amount: toAmount(6000),
      },
    });
    await prisma.variantPrice.createMany({
      data: [
        {
          id: 'e2e-variant-price-fit-slim',
          variantId: IDS.variants.fitSlim,
          currency: CurrencyCode.NGN,
          amount: toAmount(6000),
        },
        {
          id: 'e2e-variant-price-fit-regular',
          variantId: IDS.variants.fitRegular,
          currency: CurrencyCode.NGN,
          amount: toAmount(6500),
        },
      ],
    });

    await prisma.mediaAsset.createMany({
      data: [
        {
          id: IDS.mediaAssets.pendingUpload,
          sourceType: MediaSourceType.UPLOAD,
          status: MediaAssetStatus.READY,
          scanStatus: VirusScanStatus.CLEAN,
          moderationStatus: ModerationStatus.PENDING,
          moderationNotes: 'Queued for human review after customer upload.',
          originalKey: 'e2e/media/pending/original.png',
          originalUrl: placeholderImage('1200x1200', 'Pending Upload'),
          originalMime: 'image/png',
          originalBytes: 148000,
          originalWidth: 1200,
          originalHeight: 1200,
          checksum: 'checksum-e2e-pending-upload',
        },
        {
          id: IDS.mediaAssets.flaggedUpload,
          sourceType: MediaSourceType.UPLOAD,
          status: MediaAssetStatus.READY,
          scanStatus: VirusScanStatus.CLEAN,
          moderationStatus: ModerationStatus.FLAGGED,
          moderationNotes: 'Logo-like artwork needs a manual decision.',
          originalKey: 'e2e/media/flagged/original.png',
          originalUrl: placeholderImage(
            '1200x1200',
            'Flagged Artwork',
            'fde68a',
          ),
          originalMime: 'image/png',
          originalBytes: 173000,
          originalWidth: 1200,
          originalHeight: 1200,
          checksum: 'checksum-e2e-flagged-upload',
        },
        {
          id: IDS.mediaAssets.printUpload,
          sourceType: MediaSourceType.UPLOAD,
          status: MediaAssetStatus.READY,
          scanStatus: VirusScanStatus.CLEAN,
          moderationStatus: ModerationStatus.APPROVED,
          visibility: MediaVisibility.PRIVATE,
          originalKey: 'e2e/media/print/original.png',
          originalMime: 'image/png',
          originalBytes: 2400000,
          originalWidth: 3000,
          originalHeight: 2000,
          checksum: 'checksum-e2e-print-upload',
        },
      ],
    });

    await prisma.mediaDerivative.createMany({
      data: [
        {
          id: IDS.mediaDerivatives.pendingOriginal,
          assetId: IDS.mediaAssets.pendingUpload,
          type: MediaDerivativeType.ORIGINAL,
          key: 'e2e/media/pending/original.png',
          url: placeholderImage('1200x1200', 'Pending Upload'),
          mimeType: 'image/png',
          sizeBytes: 148000,
          width: 1200,
          height: 1200,
        },
        {
          id: IDS.mediaDerivatives.pendingDisplay,
          assetId: IDS.mediaAssets.pendingUpload,
          type: MediaDerivativeType.DISPLAY,
          key: 'e2e/media/pending/display.png',
          url: placeholderImage('800x800', 'Pending Upload'),
          mimeType: 'image/png',
          sizeBytes: 91000,
          width: 800,
          height: 800,
        },
        {
          id: IDS.mediaDerivatives.pendingThumb,
          assetId: IDS.mediaAssets.pendingUpload,
          type: MediaDerivativeType.THUMB,
          key: 'e2e/media/pending/thumb.png',
          url: placeholderImage('240x240', 'Pending'),
          mimeType: 'image/png',
          sizeBytes: 18000,
          width: 240,
          height: 240,
        },
        {
          id: IDS.mediaDerivatives.flaggedOriginal,
          assetId: IDS.mediaAssets.flaggedUpload,
          type: MediaDerivativeType.ORIGINAL,
          key: 'e2e/media/flagged/original.png',
          url: placeholderImage('1200x1200', 'Flagged Artwork', 'fde68a'),
          mimeType: 'image/png',
          sizeBytes: 173000,
          width: 1200,
          height: 1200,
        },
        {
          id: IDS.mediaDerivatives.flaggedDisplay,
          assetId: IDS.mediaAssets.flaggedUpload,
          type: MediaDerivativeType.DISPLAY,
          key: 'e2e/media/flagged/display.png',
          url: placeholderImage('800x800', 'Flagged Artwork', 'fde68a'),
          mimeType: 'image/png',
          sizeBytes: 102000,
          width: 800,
          height: 800,
        },
        {
          id: IDS.mediaDerivatives.flaggedThumb,
          assetId: IDS.mediaAssets.flaggedUpload,
          type: MediaDerivativeType.THUMB,
          key: 'e2e/media/flagged/thumb.png',
          url: placeholderImage('240x240', 'Flagged', 'fde68a'),
          mimeType: 'image/png',
          sizeBytes: 21000,
          width: 240,
          height: 240,
        },
      ],
    });

    await prisma.campaign.createMany({
      data: [
        {
          id: IDS.campaigns.active,
          organizerId: IDS.users.organizer,
          title: 'Campus Outreach Drive',
          slug: 'campus-outreach-drive-e2e',
          description:
            'Active campaign fixture used across e2e and admin flows.',
          story: 'Students are raising funds for outreach tees and hoodies.',
          status: CampaignStatus.ACTIVE,
          moderationStatus: ModerationStatus.APPROVED,
          currency: CurrencyCode.NGN,
          goalAmount: toAmount(50000),
          currentAmount: toAmount(33000),
          startDate: daysAgo(14),
          endDate: daysFromNow(21),
          payoutProfileId: IDS.payoutProfile,
          payoutModeOverride: PayoutMode.AUTO_APPROVAL_REQUIRED,
        },
        {
          id: IDS.campaigns.review,
          organizerId: IDS.users.organizer,
          title: 'Choir Fundraiser',
          slug: 'choir-fundraiser-e2e',
          description: 'Campaign waiting for admin review.',
          story: 'Review-state campaign fixture for admin workflows.',
          status: CampaignStatus.REVIEW,
          moderationStatus: ModerationStatus.FLAGGED,
          moderationNotes: 'AI flagged wording for manual review.',
          currency: CurrencyCode.NGN,
          goalAmount: toAmount(80000),
          currentAmount: toAmount(0),
          startDate: daysAgo(2),
          endDate: daysFromNow(30),
          payoutProfileId: IDS.payoutProfile,
          payoutModeOverride: PayoutMode.MANUAL,
        },
        {
          id: IDS.campaigns.lifecycle,
          organizerId: IDS.users.organizer,
          title: 'Lifecycle Drive',
          slug: 'lifecycle-drive-e2e',
          description: 'Campaign the end, extend and resume journeys act on.',
          story: 'A live campaign that passes every readiness check.',
          status: CampaignStatus.ACTIVE,
          moderationStatus: ModerationStatus.APPROVED,
          draftRevision: 1,
          approvedRevision: 1,
          currency: CurrencyCode.NGN,
          goalAmount: toAmount(20000),
          currentAmount: toAmount(0),
          startDate: daysAgo(7),
          endDate: daysFromNow(40),
          payoutProfileId: 'e2e-payout-profile-organizer-verified',
          payoutModeOverride: PayoutMode.MANUAL,
        },
      ],
    });

    await prisma.design.createMany({
      data: [
        {
          id: IDS.designs.pending,
          userId: IDS.users.customer,
          productId: IDS.products.tee,
          name: 'Community Tee Draft',
          designData: {
            version: 1,
            views: {
              front: {
                productViewId: IDS.productViews.teeFront,
                isUsed: true,
                layerCount: 2,
                fabricJson: {
                  objects: [
                    { type: 'textbox', text: 'Community Day 2026' },
                    seedImageLayer(IDS.designAssets.pendingUpload),
                  ],
                },
              },
            },
          },
          thumbnailUrl: placeholderImage('640x640', 'Pending Design'),
          moderationStatus: ModerationStatus.PENDING,
          moderationNotes: 'Queued for manual review after save.',
        },
        {
          id: IDS.designs.flaggedCampaign,
          userId: IDS.users.organizer,
          productId: IDS.products.hoodie,
          campaignId: IDS.campaigns.review,
          name: 'Choir Hoodie Artwork',
          designData: {
            version: 1,
            views: {
              front: {
                productViewId: IDS.productViews.hoodieFront,
                isUsed: true,
                layerCount: 2,
                fabricJson: {
                  objects: [
                    { type: 'textbox', text: 'Choir Tour 2026' },
                    seedImageLayer(IDS.designAssets.flaggedUpload),
                  ],
                },
              },
            },
          },
          thumbnailUrl: placeholderImage('640x640', 'Flagged Design', 'fde68a'),
          moderationStatus: ModerationStatus.FLAGGED,
          moderationNotes:
            'Possible trademark-style crest requires human review.',
        },
        {
          id: IDS.designs.approvedLifecycle,
          userId: IDS.users.organizer,
          productId: IDS.products.tee,
          name: 'Lifecycle Drive Artwork',
          designData: { version: 1, productId: IDS.products.tee, views: {} },
          thumbnailUrl: placeholderImage(
            '640x640',
            'Approved Design',
            'bbf7d0',
          ),
          moderationStatus: ModerationStatus.APPROVED,
        },
      ],
    });

    await prisma.designView.createMany({
      data: [
        {
          id: IDS.designViews.pendingFront,
          designId: IDS.designs.pending,
          productViewId: IDS.productViews.teeFront,
          isUsed: true,
          layerCount: 2,
        },
        {
          id: IDS.designViews.flaggedFront,
          designId: IDS.designs.flaggedCampaign,
          productViewId: IDS.productViews.hoodieFront,
          isUsed: true,
          layerCount: 2,
        },
      ],
    });

    await prisma.designAsset.createMany({
      data: [
        {
          id: IDS.designAssets.pendingUpload,
          ownerUserId: IDS.users.customer,
          mediaAssetId: IDS.mediaAssets.pendingUpload,
        },
        {
          id: IDS.designAssets.flaggedUpload,
          ownerUserId: IDS.users.organizer,
          mediaAssetId: IDS.mediaAssets.flaggedUpload,
        },
        {
          id: IDS.designAssets.printUpload,
          ownerUserId: IDS.users.customer,
          mediaAssetId: IDS.mediaAssets.printUpload,
        },
      ],
    });

    await prisma.campaignProduct.createMany({
      data: [
        {
          id: IDS.campaignProducts.activeTee,
          campaignId: IDS.campaigns.active,
          productId: IDS.products.tee,
        },
        {
          id: IDS.campaignProducts.reviewHoodie,
          campaignId: IDS.campaigns.review,
          productId: IDS.products.hoodie,
          designId: IDS.designs.flaggedCampaign,
        },
        {
          id: IDS.campaignProducts.lifecycleTee,
          campaignId: IDS.campaigns.lifecycle,
          productId: IDS.products.tee,
          designId: IDS.designs.approvedLifecycle,
        },
      ],
    });

    await prisma.campaignProductPrice.createMany({
      data: [
        {
          id: 'e2e-campaign-product-price-campus-tee',
          campaignProductId: IDS.campaignProducts.activeTee,
          currency: CurrencyCode.NGN,
          amount: toAmount(7500),
        },
        {
          id: 'e2e-campaign-product-price-choir-hoodie',
          campaignProductId: IDS.campaignProducts.reviewHoodie,
          currency: CurrencyCode.NGN,
          amount: toAmount(13500),
        },
        {
          id: 'e2e-campaign-product-price-lifecycle-tee',
          campaignProductId: IDS.campaignProducts.lifecycleTee,
          currency: CurrencyCode.NGN,
          amount: toAmount(7500),
        },
      ],
    });

    await prisma.order.createMany({
      data: [
        {
          id: IDS.orders.pending,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'PENDING_PAYMENT',
          paymentStatus: PaymentStatus.INITIATED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(6500),
          shippingFee: toAmount(2000),
          discountAmount: toAmount(0),
          totalAmount: toAmount(8500),
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-PENDING',
          expiresAt: daysFromNow(1),
        },
        {
          id: IDS.orders.paidCampaign,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'PAID',
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(15000),
          shippingFee: toAmount(0),
          discountAmount: toAmount(0),
          totalAmount: toAmount(15000),
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-PAID',
          campaignId: IDS.campaigns.active,
        },
        {
          id: IDS.orders.processing,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'PROCESSING',
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(12000),
          shippingFee: toAmount(2000),
          discountAmount: toAmount(0),
          totalAmount: toAmount(14000),
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-PROCESSING',
        },
        {
          id: IDS.orders.fulfilled,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'FULFILLED',
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(21000),
          shippingFee: toAmount(2000),
          discountAmount: toAmount(0),
          totalAmount: toAmount(23000),
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-FULFILLED',
        },
        {
          id: IDS.orders.deliveredCampaign,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'DELIVERED',
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(18000),
          shippingFee: toAmount(0),
          discountAmount: toAmount(0),
          totalAmount: toAmount(18000),
          // TTW-108: a paid order with its VAT snapshot, so it can be invoiced (18000 x 0.075 / 1.075).
          vatAmount: '1255.81',
          vatRateSnapshot: '0.0750',
          pricesIncludeVatSnapshot: true,
          vatAppliesToShippingSnapshot: true,
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-DELIVERED',
          campaignId: IDS.campaigns.active,
        },
        {
          id: IDS.orders.cancelled,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'CANCELLED',
          paymentStatus: PaymentStatus.FAILED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(6500),
          shippingFee: toAmount(2000),
          discountAmount: toAmount(0),
          totalAmount: toAmount(8500),
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-CANCELLED',
          cancelledAt: daysAgo(2),
        },
        {
          id: IDS.orders.refunded,
          userId: IDS.users.customer,
          shippingAddressId: IDS.address,
          status: 'REFUNDED',
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          subtotalAmount: toAmount(13000),
          shippingFee: toAmount(2000),
          discountAmount: toAmount(0),
          totalAmount: toAmount(15000),
          shipRecipientName: 'Kemi Customer',
          shipPhone: '+2348000000004',
          shipLine1: '12 Allen Avenue',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
          paymentReference: 'E2E-PAY-REF-REFUNDED',
        },
      ],
    });

    await prisma.orderItem.createMany({
      data: [
        {
          id: IDS.orderItems.pending,
          orderId: IDS.orders.pending,
          productId: IDS.products.tee,
          variantId: IDS.variants.teeNavyM,
          // TTW-101: a design with no frozen copy, like an order placed before the copy
          // existed: the admin must say so rather than read the live design.
          designId: IDS.designs.pending,
          quantity: 1,
          unitBasePrice: toAmount(6500),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(6500),
          variantSnapshot: variantSnapshot('Size', 'size', 'Medium', 'M'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
        },
        {
          id: IDS.orderItems.paidCampaign,
          orderId: IDS.orders.paidCampaign,
          productId: IDS.products.tee,
          variantId: IDS.variants.teeNavyM,
          campaignId: IDS.campaigns.active,
          quantity: 2,
          unitBasePrice: toAmount(7500),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(7500),
          variantSnapshot: variantSnapshot('Color', 'color', 'Navy', 'NAVY'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
        },
        {
          id: IDS.orderItems.processing,
          orderId: IDS.orders.processing,
          productId: IDS.products.hoodie,
          variantId: IDS.variants.hoodieBlackS,
          quantity: 1,
          unitBasePrice: toAmount(12000),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(12000),
          variantSnapshot: variantSnapshot('Size', 'size', 'Small', 'S'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
          // TTW-101: what the print shop reads (frozen design, two sides). Hand-written: the
          // item has no live design, which proves the screen reads the copy only.
          designSnapshot: {
            version: 1,
            capturedAt: '2026-11-01T09:00:00.000Z',
            designId: 'e2e-design-frozen-choir',
            designName: 'Frozen Choir Artwork',
            productId: IDS.products.hoodie,
            views: [
              {
                key: 'front',
                displayName: 'Front',
                sortOrder: 0,
                productViewId: IDS.productViews.hoodieFront,
                printArea: { x: 0.2, y: 0.25, width: 0.6, height: 0.5 },
                layers: [
                  {
                    kind: 'image',
                    designAssetId: IDS.designAssets.printUpload,
                    left: 40,
                    top: 30,
                    width: 400,
                    height: 300,
                    scaleX: 0.5,
                    scaleY: 0.5,
                    angle: 0,
                  },
                  {
                    kind: 'text',
                    text: 'Choir Tour 2026',
                    fontFamily: 'Inter',
                    fontSize: 32,
                    fontStyle: 'italic',
                    underline: true,
                    fill: '#112233',
                    left: 60,
                    top: 260,
                    width: 220,
                    height: 40,
                    scaleX: 1,
                    scaleY: 1,
                    angle: 0,
                  },
                ],
              },
              {
                key: 'back',
                displayName: 'Back',
                sortOrder: 1,
                productViewId: 'e2e-product-view-hoodie-back',
                printArea: null,
                layers: [
                  {
                    kind: 'text',
                    text: 'Sing Loud',
                    fontFamily: 'Inter',
                    fontSize: 28,
                    fill: '#aa0000',
                    left: 80,
                    top: 100,
                    width: 160,
                    height: 36,
                    scaleX: 1,
                    scaleY: 1,
                    angle: 10,
                  },
                ],
              },
            ],
          },
        },
        {
          id: IDS.orderItems.fulfilled,
          orderId: IDS.orders.fulfilled,
          productId: IDS.products.tee,
          variantId: IDS.variants.teeWhiteL,
          quantity: 3,
          unitBasePrice: toAmount(7000),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(7000),
          variantSnapshot: variantSnapshot('Color', 'color', 'White', 'WHITE'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
        },
        {
          id: IDS.orderItems.deliveredCampaign,
          orderId: IDS.orders.deliveredCampaign,
          productId: IDS.products.tee,
          variantId: IDS.variants.teeWhiteL,
          campaignId: IDS.campaigns.active,
          quantity: 2,
          unitBasePrice: toAmount(9000),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(9000),
          variantSnapshot: variantSnapshot('Size', 'size', 'Large', 'L'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
        },
        {
          id: IDS.orderItems.cancelled,
          orderId: IDS.orders.cancelled,
          productId: IDS.products.tee,
          variantId: IDS.variants.teeNavyM,
          quantity: 1,
          unitBasePrice: toAmount(6500),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(6500),
          variantSnapshot: variantSnapshot('Color', 'color', 'Navy', 'NAVY'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
        },
        {
          id: IDS.orderItems.refunded,
          orderId: IDS.orders.refunded,
          productId: IDS.products.hoodie,
          variantId: IDS.variants.hoodieBlackM,
          quantity: 1,
          unitBasePrice: toAmount(13000),
          unitViewSurcharge: toAmount(0),
          unitDiscountAmount: toAmount(0),
          unitFinalPrice: toAmount(13000),
          variantSnapshot: variantSnapshot('Size', 'size', 'Medium', 'M'),
          productNameSnapshot: 'E2E Product',
          variantDisplaySnapshot: 'E2E Variant',
          optionPresentationSnapshot: variantSnapshot('Size', 'size', 'M', 'M'),
          snapshotSource: OrderItemSnapshotSource.PURCHASE,
          snapshotVersion: 1,
        },
      ],
    });

    await prisma.payment.createMany({
      data: [
        {
          id: IDS.payments.pending,
          orderId: IDS.orders.pending,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_pending',
          status: PaymentStatus.INITIATED,
          currency: CurrencyCode.NGN,
          amount: toAmount(8500),
          idempotencyKey: 'idem_e2e_pending',
        },
        {
          id: IDS.payments.paidCampaign,
          orderId: IDS.orders.paidCampaign,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_paid_campaign',
          status: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          amount: toAmount(15000),
          idempotencyKey: 'idem_e2e_paid_campaign',
        },
        {
          id: IDS.payments.processing,
          orderId: IDS.orders.processing,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_processing',
          status: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          amount: toAmount(14000),
          idempotencyKey: 'idem_e2e_processing',
        },
        {
          id: IDS.payments.fulfilled,
          orderId: IDS.orders.fulfilled,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_fulfilled',
          status: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          amount: toAmount(23000),
          idempotencyKey: 'idem_e2e_fulfilled',
        },
        {
          id: IDS.payments.deliveredCampaign,
          orderId: IDS.orders.deliveredCampaign,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_delivered_campaign',
          status: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          amount: toAmount(18000),
          idempotencyKey: 'idem_e2e_delivered_campaign',
        },
        {
          id: IDS.payments.cancelled,
          orderId: IDS.orders.cancelled,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_cancelled',
          status: PaymentStatus.FAILED,
          currency: CurrencyCode.NGN,
          amount: toAmount(8500),
          idempotencyKey: 'idem_e2e_cancelled',
        },
        {
          id: IDS.payments.refunded,
          orderId: IDS.orders.refunded,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'pay_e2e_refunded',
          status: PaymentStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          amount: toAmount(15000),
          idempotencyKey: 'idem_e2e_refunded',
        },
      ],
    });

    await prisma.refund.create({
      data: {
        id: IDS.refunds.refunded,
        orderId: IDS.orders.refunded,
        provider: PaymentProvider.PAYSTACK,
        providerRef: 'refund_e2e_refunded_order',
        status: RefundStatus.SUCCEEDED,
        currency: CurrencyCode.NGN,
        amount: toAmount(15000),
        reason: 'Customer requested a size correction',
      },
    });

    await prisma.payoutRun.createMany({
      data: [
        {
          id: IDS.payoutRuns.pendingApproval,
          scheduledFor: daysFromNow(1),
          cutoffAt: daysAgo(2),
          mode: PayoutMode.AUTO_APPROVAL_REQUIRED,
          status: PayoutRunStatus.PENDING_APPROVAL,
          requestedByUserId: IDS.users.adminPrimary,
        },
        {
          id: IDS.payoutRuns.completed,
          scheduledFor: daysAgo(4),
          cutoffAt: daysAgo(6),
          mode: PayoutMode.AUTO_APPROVAL_REQUIRED,
          status: PayoutRunStatus.COMPLETED,
          requestedByUserId: IDS.users.adminPrimary,
          approvedByUserId: IDS.users.adminApprover,
          approvedAt: daysAgo(4),
          executedAt: daysAgo(3),
        },
      ],
    });

    await prisma.payout.createMany({
      data: [
        {
          id: IDS.payouts.pendingApproval,
          campaignId: IDS.campaigns.active,
          payoutRunId: IDS.payoutRuns.pendingApproval,
          recipientUserId: IDS.users.organizer,
          provider: PaymentProvider.PAYSTACK,
          status: PayoutStatus.PENDING_APPROVAL,
          currency: CurrencyCode.NGN,
          amount: toAmount(12000),
          snapshotBankCode: '058',
          snapshotAccountName: 'Tobi Organizer',
          snapshotAccountMask: '***6789',
          snapshotRecipientCode: 'RCP_e2e_organizer',
        },
        {
          id: IDS.payouts.succeeded,
          campaignId: IDS.campaigns.active,
          payoutRunId: IDS.payoutRuns.completed,
          recipientUserId: IDS.users.organizer,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'trf_e2e_succeeded',
          status: PayoutStatus.SUCCEEDED,
          currency: CurrencyCode.NGN,
          amount: toAmount(10000),
          snapshotBankCode: '058',
          snapshotAccountName: 'Tobi Organizer',
          snapshotAccountMask: '***6789',
          snapshotRecipientCode: 'RCP_e2e_organizer',
        },
        {
          id: IDS.payouts.failed,
          campaignId: IDS.campaigns.active,
          payoutRunId: IDS.payoutRuns.completed,
          recipientUserId: IDS.users.organizer,
          provider: PaymentProvider.PAYSTACK,
          providerRef: 'trf_e2e_failed',
          status: PayoutStatus.FAILED,
          currency: CurrencyCode.NGN,
          amount: toAmount(8000),
          failureReason: 'Bank network timeout',
          snapshotBankCode: '058',
          snapshotAccountName: 'Tobi Organizer',
          snapshotAccountMask: '***6789',
          snapshotRecipientCode: 'RCP_e2e_organizer',
        },
        {
          id: IDS.payouts.manualAdjustment,
          campaignId: IDS.campaigns.active,
          recipientUserId: IDS.users.organizer,
          provider: PaymentProvider.PAYSTACK,
          status: PayoutStatus.PENDING_APPROVAL,
          currency: CurrencyCode.NGN,
          amount: toAmount(2500),
          requestedByUserId: IDS.users.adminPrimary,
          approvalReason: null,
          isManualAdjustment: true,
          snapshotBankCode: '058',
          snapshotAccountName: 'Tobi Organizer',
          snapshotAccountMask: '***6789',
          snapshotRecipientCode: 'RCP_e2e_organizer',
        },
      ],
    });

    await prisma.campaignBalanceLedgerEntry.createMany({
      data: [
        {
          id: IDS.ledgerEntries.settledPaidCampaign,
          campaignId: IDS.campaigns.active,
          entryType: LedgerEntryType.PAYMENT_SETTLED,
          amount: toAmount(15000),
          currency: CurrencyCode.NGN,
          availableAt: daysAgo(9),
          orderId: IDS.orders.paidCampaign,
          metadata: { source: 'e2e-seed', orderStatus: 'PAID' },
        },
        {
          id: IDS.ledgerEntries.settledDeliveredCampaign,
          campaignId: IDS.campaigns.active,
          entryType: LedgerEntryType.PAYMENT_SETTLED,
          amount: toAmount(18000),
          currency: CurrencyCode.NGN,
          availableAt: daysAgo(8),
          orderId: IDS.orders.deliveredCampaign,
          metadata: { source: 'e2e-seed', orderStatus: 'DELIVERED' },
        },
        {
          id: IDS.ledgerEntries.payoutSucceeded,
          campaignId: IDS.campaigns.active,
          entryType: LedgerEntryType.PAYOUT_SUCCEEDED,
          amount: toAmount(-10000),
          currency: CurrencyCode.NGN,
          availableAt: daysAgo(3),
          payoutId: IDS.payouts.succeeded,
          metadata: { source: 'e2e-seed' },
        },
        {
          id: IDS.ledgerEntries.payoutReservedFailed,
          campaignId: IDS.campaigns.active,
          entryType: LedgerEntryType.PAYOUT_RESERVED,
          amount: toAmount(-8000),
          currency: CurrencyCode.NGN,
          availableAt: daysAgo(3),
          payoutId: IDS.payouts.failed,
          metadata: { source: 'e2e-seed' },
        },
        {
          id: IDS.ledgerEntries.payoutFailedRelease,
          campaignId: IDS.campaigns.active,
          entryType: LedgerEntryType.PAYOUT_FAILED,
          amount: toAmount(8000),
          currency: CurrencyCode.NGN,
          availableAt: daysAgo(3),
          payoutId: IDS.payouts.failed,
          metadata: { source: 'e2e-seed' },
        },
      ],
    });

    // TTW-110: four failed confirmation e-mails (one not yet acknowledged).
    // The API masks a recipient to its first letter: each one starts with its own.
    const failedEmails: Array<[string, boolean, string]> = [
      [IDS.failedEmails.open, false, 'oscar'],
      [IDS.failedEmails.acknowledged, true, 'ada'],
      [IDS.failedEmails.bulkA, true, 'bola'],
      [IDS.failedEmails.bulkB, true, 'chike'],
    ];
    for (const [id, acknowledged, recipientName] of failedEmails) {
      await prisma.notificationOutbox.create({
        data: {
          id,
          eventName: 'PaymentConfirmed',
          channel: NotificationChannel.EMAIL,
          recipient: `${recipientName}.failed@example.com`,
          payload: { orderNumber: `ORD-${id}` },
          effectKey: `${id}:EMAIL`,
          generation: 1,
          status: NotificationStatus.FAILED,
          attempts: 3,
          lastError: 'SMTP connection timed out',
          deadLetterAckStatus: acknowledged
            ? DeadLetterAckStatus.ACKNOWLEDGED
            : DeadLetterAckStatus.OPEN,
          deadLetterAckAt: acknowledged ? daysAgo(1) : null,
          deliveryAttempts: {
            create: [1, 2, 3].map((attemptNumber) => ({
              attemptNumber,
              outcome: NotificationAttemptOutcome.FAILURE,
              errorClass: 'TimeoutError',
              errorMessage: 'SMTP connection timed out',
              durationMs: 30000,
              startedAt: daysAgo(2),
              finishedAt: daysAgo(2),
            })),
          },
        },
      });
    }

    console.log('Seeded deterministic e2e dummy data.');
    console.log('Credentials:');
    console.log(`- Admin: admin.e2e@tamiym.test / ${FIXTURE_PASSWORD}`);
    console.log(`- Approver: approver.e2e@tamiym.test / ${FIXTURE_PASSWORD}`);
    console.log(`- Organizer: organizer.e2e@tamiym.test / ${FIXTURE_PASSWORD}`);
    console.log(`- Customer: customer.e2e@tamiym.test / ${FIXTURE_PASSWORD}`);
    console.log(
      `- Admin MFA TOTP secret (seed only): ${E2E_ADMIN_TOTP_SECRET}`,
    );
    console.log(
      `- Admin MFA recovery codes (primary, seed only): ${E2E_ADMIN_RECOVERY_CODES.join(', ')}`,
    );
    console.log(
      `- Admin MFA recovery codes (approver, seed only): ${E2E_APPROVER_RECOVERY_CODES.join(', ')}`,
    );
    console.log(
      `- Admin enroll (no MFA yet): admin.enroll.e2e@tamiym.test / ${FIXTURE_PASSWORD}`,
    );
    console.log('Fixtures:');
    console.log('- Products: classic-tee-e2e, campus-hoodie-e2e');
    console.log(
      '- Campaigns: campus-outreach-drive-e2e, choir-fundraiser-e2e, lifecycle-drive-e2e',
    );
    console.log(
      '- Designs: Community Tee Draft (pending), Choir Hoodie Artwork (flagged)',
    );
    console.log('- Media assets: pending upload, flagged artwork');
  } finally {
    await closePrismaScriptContext(context);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
