/** How long an admin-deleted account can be restored. Stated in the privacy policy. */
export const ACCOUNT_RESTORE_DAYS = 90;

/** Accounts handled by one scheduled run, per phase. */
export const ACCOUNT_PURGE_BATCH_SIZE = 50;

export const PURGE_BLOCKED = {
  OPEN_BUSINESS: 'OPEN_BUSINESS',
  LEGAL_HOLD: 'LEGAL_HOLD',
  ERASURE_FAILED: 'ERASURE_FAILED',
  FILE_DELETE_FAILED: 'FILE_DELETE_FAILED',
} as const;
