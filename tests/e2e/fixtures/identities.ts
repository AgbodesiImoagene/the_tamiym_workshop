/** Seeded e2e identities from apps/api/scripts/seed-e2e-dummy-data.ts */
export const E2E_PASSWORD = 'TestPassword1!';

/**
 * Deterministic admin TOTP secret written by seed:e2e (must stay in sync with
 * `E2E_ADMIN_TOTP_SECRET` in apps/api/scripts/seed-e2e-dummy-data.ts).
 */
export const E2E_ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

/**
 * Deterministic recovery codes for primary admin only (hashed at rest in seed).
 * Indexed by Playwright retry so CI retries remain idempotent.
 */
export const E2E_ADMIN_RECOVERY_CODES = [
  'A1B2-C3D4-E5F6-7890-ABCD-EF01-2345-6789',
  'B2C3-D4E5-F678-90AB-CDEF-0123-4567-89AB',
  'C3D4-E5F6-7890-ABCD-EF01-2345-6789-ABCD',
] as const;

/** Distinct hashes from primary — DB enforces global unique codeHash. */
export const E2E_APPROVER_RECOVERY_CODES = [
  'D4E5-F678-90AB-CDEF-0123-4567-89AB-CDEF',
  'E5F6-7890-ABCD-EF01-2345-6789-ABCD-EF01',
  'F678-90AB-CDEF-0123-4567-89AB-CDEF-0123',
] as const;

/** Stable seed id for the unenrolled admin (MFA reset target). */
export const E2E_ADMIN_ENROLL_USER_ID = 'e2e-user-admin-enroll';

export const e2eUsers = {
  admin: {
    email: 'admin.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'ADMIN' as const,
    totpSecret: E2E_ADMIN_TOTP_SECRET,
    recoveryCodes: E2E_ADMIN_RECOVERY_CODES,
  },
  /** Seeded without MFA — for enrollment UI smoke only. */
  adminEnroll: {
    id: E2E_ADMIN_ENROLL_USER_ID,
    email: 'admin.enroll.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'ADMIN' as const,
  },
  /** Same TOTP as primary; used to avoid admin_login throttle collisions. */
  adminApprover: {
    email: 'approver.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'ADMIN' as const,
    totpSecret: E2E_ADMIN_TOTP_SECRET,
    recoveryCodes: E2E_APPROVER_RECOVERY_CODES,
  },
  /** TTW-317: Admin manager role (invites and assigns roles, cannot edit roles). Same TOTP. */
  adminManager: {
    email: 'manager.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'ADMIN' as const,
    totpSecret: E2E_ADMIN_TOTP_SECRET,
  },
  organiser: {
    email: 'organizer.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'ORGANIZER' as const,
  },
  customer: {
    email: 'customer.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  /**
   * Dedicated to the password-reset journey (TTW-089). The journey changes the password to
   * `ResetPassword1!`; never request a reset for this user: the API would delete its seeded tokens.
   */
  passwordReset: {
    email: 'reset.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  /**
   * TTW-217: its only address is in a deactivated state, so checkout refuses
   * it. Seeded that way because no admin route deactivates a state.
   */
  customerUndeliverable: {
    email: 'undeliverable.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  /** TTW-217: active state (Lagos) but its address is linked to a deactivated LGA. */
  customerUndeliverableLga: {
    email: 'undeliverable-lga.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  /**
   * TTW-231: one customer per checkout journey that saves the address at "Review quote".
   * The order fingerprint covers that address, so journeys sharing the main customer's
   * address overwrote each other when they ran in parallel.
   */
  checkoutIdempotency: {
    email: 'checkout-idempotency.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  checkoutInstructions: {
    email: 'checkout-instructions.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  checkoutNote: {
    email: 'checkout-note.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  /** TTW-058: orders saved designs, then checks out (saves the address). */
  designOrder: {
    email: 'design-order.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
  /** TTW-107: places an unpaid order (saves the address), then cancels it. */
  orderCancel: {
    email: 'order-cancel.e2e@tamiym.test',
    password: E2E_PASSWORD,
    role: 'CUSTOMER' as const,
  },
} as const;

/**
 * Raw password-reset tokens written by seed:e2e for `e2eUsers.passwordReset`
 * (TTW-089). The API keeps only their sha256, so the emailed link cannot be read
 * in a test. One valid token per Playwright attempt (retries stay idempotent);
 * keep in sync with apps/api/scripts/seed-e2e-dummy-data.ts.
 */
export const E2E_PASSWORD_RESET_TOKENS = [
  'e2e-reset-token-attempt-0',
  'e2e-reset-token-attempt-1',
  'e2e-reset-token-attempt-2',
] as const;
export const E2E_EXPIRED_PASSWORD_RESET_TOKEN = 'e2e-reset-token-expired';

/**
 * TTW-090: customers whose email is not verified, one per Playwright attempt, each with a raw
 * verification token written by seed:e2e (the API keeps only its sha256, and an email cannot be
 * read in a test). Keep in sync with apps/api/scripts/seed-e2e-dummy-data.ts.
 */
export const e2eUnverifiedCustomers = [0, 1].map((attempt) => ({
  email: `unverified.${attempt}.e2e@tamiym.test`,
  password: E2E_PASSWORD,
  verificationToken: `e2e-verify-token-attempt-${attempt}`,
}));

export const urls = {
  api: process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3001',
  web: process.env.PLAYWRIGHT_WEB_URL ?? 'http://localhost:3000',
  app: process.env.PLAYWRIGHT_APP_URL ?? 'http://localhost:3002',
  admin: process.env.PLAYWRIGHT_ADMIN_URL ?? 'http://localhost:3003',
};
