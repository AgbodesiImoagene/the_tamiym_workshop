import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient, type ApiError } from './api';
import type { ModerationStatus } from './designs';

/**
 * TTW-392: the admin moderation appeals queue. The routes are
 * `GET /admin/moderation/appeals`, `GET /admin/moderation/appeals/:id` and
 * `POST /admin/moderation/appeals/:id/resolve` (permission `moderation.manage`). Their responses
 * are not described in the OpenAPI document, so the shapes below follow
 * `ModerationAppealsAdminService` and `ResolveAppealDto`.
 */

export type AppealStatus = 'PENDING' | 'WITHDRAWN' | 'UPHELD' | 'OVERTURNED' | 'ESCALATED';
export type AppealSubjectType = 'DESIGN' | 'MEDIA' | 'CAMPAIGN';
export type AppealResolution = 'UPHELD' | 'OVERTURNED';
/** The outcomes the API accepts for an overturned appeal. */
export type AppealOutcome = Extract<ModerationStatus, 'APPROVED' | 'REJECTED' | 'FLAGGED'>;

export interface AppealOwner {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/** The moderated item. `label` and `currentStatus` are null when the item no longer exists. */
export interface AppealSubject {
  type: AppealSubjectType;
  id: string;
  label: string | null;
  currentStatus: ModerationStatus | null;
}

export interface AppealDecision {
  id: string;
  subjectType: AppealSubjectType;
  subjectId: string;
  outcome: ModerationStatus;
  actorKind: 'AI' | 'ADMIN' | 'SYSTEM' | 'APPEAL_RESOLUTION';
  reasonCodes: string[];
  createdAt: string;
}

/** The detail also carries what only admins may read. */
export interface AppealDecisionDetail extends AppealDecision {
  actorUserId: string | null;
  policyVersion: string;
  modelVersion: string | null;
  customerExplanation: string | null;
  internalEvidence: unknown;
}

interface AppealBase {
  id: string;
  decisionId: string;
  ownerUserId: string;
  status: AppealStatus;
  statement: string;
  createdAt: string;
  reviewedAt: string | null;
  withdrawnAt: string | null;
  owner: AppealOwner | null;
  subject: AppealSubject;
}

export interface AdminAppealRow extends AppealBase {
  decision: AppealDecision;
}

export interface AdminAppealDetail extends AppealBase {
  reviewedByUserId: string | null;
  resolutionDecisionId: string | null;
  decision: AppealDecisionDetail;
  /** Every decision on the item, oldest first. */
  history: AppealDecisionDetail[];
}

export const ADMIN_APPEALS_PAGE_SIZE = 10;

/** Filter tabs of the queue: what needs a person first, then the closed ones. */
export const APPEAL_STATUS_FILTERS: { label: string; value: AppealStatus | undefined }[] = [
  { label: 'Pending', value: 'PENDING' },
  { label: 'Upheld', value: 'UPHELD' },
  { label: 'Overturned', value: 'OVERTURNED' },
  { label: 'Withdrawn', value: 'WITHDRAWN' },
  { label: 'All', value: undefined },
];

export const APPEAL_STATUS_BADGE: Record<
  AppealStatus,
  { variant: 'brand' | 'accent' | 'neutral' | 'danger'; label: string }
> = {
  PENDING: { variant: 'brand', label: 'Pending' },
  UPHELD: { variant: 'danger', label: 'Upheld' },
  OVERTURNED: { variant: 'accent', label: 'Overturned' },
  WITHDRAWN: { variant: 'neutral', label: 'Withdrawn' },
  ESCALATED: { variant: 'brand', label: 'Escalated' },
};

export const SUBJECT_TYPE_LABELS: Record<AppealSubjectType, string> = {
  DESIGN: 'Design',
  MEDIA: 'Image',
  CAMPAIGN: 'Campaign',
};

export const OUTCOME_LABELS: Record<ModerationStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  FLAGGED: 'Flagged',
};

export const ACTOR_LABELS: Record<AppealDecision['actorKind'], string> = {
  AI: 'AI screening',
  ADMIN: 'Admin',
  SYSTEM: 'System',
  APPEAL_RESOLUTION: 'Appeal review',
};

const REASON_CODE_LABELS: Record<string, string> = {
  AI_APPROVE: 'AI approve',
  AI_FLAG: 'AI flag',
  AI_REJECT: 'AI reject',
  AI_UNAVAILABLE: 'AI unavailable',
  AI_NO_CONTENT: 'AI: nothing to screen',
  ADMIN_APPROVE: 'Admin approve',
  ADMIN_REJECT: 'Admin reject',
  ADMIN_FLAG: 'Admin flag',
  LEGACY_BACKFILL: 'Earlier status',
  APPEAL_UPHELD: 'Appeal upheld',
  APPEAL_OVERTURNED: 'Appeal overturned',
  SYSTEM_RESUBMIT: 'Copy of a reviewed design',
  SYSTEM_REVIEW_REQUIRED: 'Held for a person',
  SYSTEM_REJECTION_HELD: 'Rejection kept on a copy',
};

export function reasonCodeLabel(code: string): string {
  return REASON_CODE_LABELS[code] ?? code;
}

export const APPEAL_NOTES_MAX_CHARS = 4000;
/** `CUSTOMER_EXPLANATION_OVERRIDE_MAX_CHARS` in the API: a longer message is replaced by a template. */
export const APPEAL_OWNER_MESSAGE_MAX_CHARS = 500;

// ─── API calls ────────────────────────────────────────────────────────────────

export async function getAdminAppeals(params: { page?: number; status?: AppealStatus }) {
  const query = buildPageQuery({ limit: ADMIN_APPEALS_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminAppealRow>>(`/admin/moderation/appeals?${query}`);
}

export async function getAdminAppeal(id: string) {
  return apiClient.get<AdminAppealDetail>(`/admin/moderation/appeals/${encodeURIComponent(id)}`);
}

export interface ResolveAppealBody {
  resolution: AppealResolution;
  notes: string;
  /** Only with `OVERTURNED`. */
  status?: AppealOutcome;
  customerExplanation?: string;
}

export async function resolveAdminAppeal(id: string, body: ResolveAppealBody) {
  return apiClient.post<{ appeal: AdminAppealDetail }>(
    `/admin/moderation/appeals/${encodeURIComponent(id)}/resolve`,
    body
  );
}

// ─── Form logic ───────────────────────────────────────────────────────────────

export interface ResolveForm {
  resolution: AppealResolution;
  reason: string;
  /** Used only when overturning; the API default is APPROVED. */
  newStatus?: AppealOutcome;
  ownerMessage?: string;
}

export type ResolveBuild = { ok: true; body: ResolveAppealBody } | { ok: false; error: string };

/**
 * Checks the form against the API's rules (`ResolveAppealDto`) so nothing is sent that the API
 * would refuse: the reason is required, and the new outcome is sent only when overturning.
 */
export function buildResolveInput(form: ResolveForm): ResolveBuild {
  const notes = form.reason.trim();
  if (!notes) return { ok: false, error: 'Enter the reason for your decision.' };
  if (notes.length > APPEAL_NOTES_MAX_CHARS) {
    return {
      ok: false,
      error: `The reason must be ${APPEAL_NOTES_MAX_CHARS} characters or fewer.`,
    };
  }
  const ownerMessage = form.ownerMessage?.trim();
  if (ownerMessage && ownerMessage.length > APPEAL_OWNER_MESSAGE_MAX_CHARS) {
    return {
      ok: false,
      error: `The message to the owner must be ${APPEAL_OWNER_MESSAGE_MAX_CHARS} characters or fewer.`,
    };
  }
  const body: ResolveAppealBody = { resolution: form.resolution, notes };
  if (form.resolution === 'OVERTURNED') body.status = form.newStatus ?? 'APPROVED';
  if (ownerMessage) body.customerExplanation = ownerMessage;
  return { ok: true, body };
}

/** The appeal is no longer pending (resolved or withdrawn meanwhile): the screen must reload it. */
export function isStaleAppealError(error: Pick<ApiError, 'statusCode' | 'message'> | undefined) {
  return error?.statusCode === 409 || /only pending appeals/i.test(error?.message ?? '');
}

/** A plain message for what the API can answer when resolving. */
export function appealErrorMessage(error: Pick<ApiError, 'statusCode' | 'message'> | undefined) {
  if (error?.statusCode === 403) {
    return 'You made the decision under appeal, so another reviewer must resolve this appeal.';
  }
  if (isStaleAppealError(error)) {
    return 'This appeal has already been resolved or withdrawn. Reload to see its current state.';
  }
  return error?.message || 'We could not resolve this appeal. Try again.';
}

/** Where an admin reviews the moderated item itself. */
export function subjectReviewHref(subject: Pick<AppealSubject, 'type' | 'id'>): string {
  const base = {
    DESIGN: '/admin/moderation/designs',
    MEDIA: '/admin/moderation/media',
    CAMPAIGN: '/admin/moderation/campaigns',
  }[subject.type];
  return `${base}/${subject.id}`;
}

export function ownerName(owner: AppealOwner | null): string {
  if (!owner) return 'Unknown owner';
  return [owner.firstName, owner.lastName].filter(Boolean).join(' ').trim() || owner.email;
}
