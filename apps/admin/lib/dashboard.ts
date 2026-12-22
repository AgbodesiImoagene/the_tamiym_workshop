import {
  CampaignStatus,
  CurrencyCode,
  OrderStatus,
  PaymentStatus,
  PayoutMode,
  PayoutStatus,
  UserRole,
} from '@tamiym/types';
import type { components } from '@tamiym/types';
import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient } from './api';
import { TEAM_PAGE_SIZE } from './team-view';
import type { PrintFiles, ProductPreview } from './print-files';

export type AdminCampaignStatus = CampaignStatus | 'REVIEW';

export interface AdminAnalyticsMeta {
  definitionVersion: string;
  generatedAt: string;
  dataCutoffAt: string;
  timezone: string;
  currency: string;
  appliedFilters: Record<string, unknown>;
  freshness: {
    status: 'OK' | 'STALE' | 'UNKNOWN';
    sloMs: number;
    lastReconciliationFinishedAt: string | null;
  };
}

export interface AdminOverview {
  ordersCount: number;
  ordersPaidCount: number;
  /** Settled revenue (TTW-036 catalogue); not PAID-order gross. */
  totalRevenue: number;
  currency: string;
  campaignsCount: number;
  campaignsActiveCount: number;
  meta?: AdminAnalyticsMeta;
  metrics?: {
    settledRevenue: number;
    refundedValue: number;
    netRevenue: number;
    grossOrderValue: number;
  };
}

export interface AdminOrder {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  currency: string;
  createdAt: string;
  user: {
    id: string;
    email: string;
    firstName?: string | null;
    lastName?: string | null;
  };
}

export interface AdminShipmentEvent {
  id: string;
  type: string;
  occurredAt: string;
  customerMessage?: string | null;
  privateNotes?: string | null;
  exceptionCode?: string | null;
}

export interface AdminShipment {
  id: string;
  orderId: string;
  status: string;
  direction: string;
  carrierCode: string;
  carrierName?: string | null;
  serviceCode?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  estimatedDeliveryAt?: string | null;
  exceptionCode?: string | null;
  privateNotes?: string | null;
  createdAt: string;
  events: AdminShipmentEvent[];
}

export interface AdminOrderDetail extends AdminOrder {
  shipments?: AdminShipment[];
  /** Plain text typed by the customer at checkout (TTW-197); show it as text, never as HTML. */
  customerNote?: string | null;
  subtotalAmount: number;
  shippingFee: number;
  discountAmount: number;
  // Shipping snapshot saved when the order was placed (TTW-198). It does not follow later
  // edits of the customer's address, unlike the linked address row.
  shipRecipientName?: string | null;
  shipPhone?: string | null;
  shipLine1: string;
  shipLine2?: string | null;
  shipCity: string;
  shipState: string;
  shipPostalCode?: string | null;
  shipCountry: string;
  shipLandmark?: string | null;
  shipInstructions?: string | null;
  items: Array<{
    id: string;
    quantity: number;
    product: {
      id: string;
      name: string;
      slug: string;
    };
    variant: {
      id: string;
      name: string;
      sku: string;
    };
    design?: {
      id: string;
      name: string;
    } | null;
    /** TTW-101: the design frozen when the order was placed. Null when none was recorded. */
    printFiles?: PrintFiles | null;
    /** TTW-305: the product photo and the template of each side, in the ordered colour. */
    productPreview?: ProductPreview | null;
  }>;
  /** TTW-329: refund reasons the policy allows for this order, computed by the API. */
  refundOptions?: {
    allowedReasonCodes: string[];
    blockedMessage: string | null;
    /** Set for a late payment: it can only be refunded in full. */
    requiredAmount: number | null;
  };
  refunds?: Array<{
    id: string;
    amount: number;
    currency: string;
    status: string;
    reason?: string | null;
    providerRef?: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface AdminCampaign {
  id: string;
  title: string;
  slug: string;
  status: AdminCampaignStatus;
  createdAt: string;
  updatedAt: string;
  currency: string;
  goalAmount?: number | null;
  currentAmount?: number | null;
  rejectionReason?: string | null;
  moderationStatus?: string | null;
  moderationNotes?: string | null;
  payoutModeOverride?: string | null;
  organizer?: {
    id: string;
    email: string;
    firstName?: string | null;
    lastName?: string | null;
  };
  products?: Array<{
    id: string;
    product: {
      id: string;
      name: string;
    };
    design?: {
      id: string;
      name: string;
      moderationStatus: string;
      moderationNotes?: string | null;
    } | null;
  }>;
}

export interface AdminCampaignDetail {
  id: string;
  title: string;
  slug: string;
  status: AdminCampaignStatus;
  currency: string;
  /** Decimal amounts: the API sends strings (older responses sent numbers). */
  goalAmount?: number | string | null;
  currentAmount?: number | string | null;
  description?: string | null;
  story?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  rejectionReason?: string | null;
  moderationStatus?: string | null;
  moderationNotes?: string | null;
  payoutModeOverride?: string | null;
  createdAt: string;
  updatedAt: string;
  organizer: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  };
  products: Array<{
    id: string;
    product: {
      id: string;
      name: string;
      slug: string;
      status: string;
      thumbnailUrl: string | null;
    };
    design: {
      id: string;
      name: string;
      thumbnailUrl: string | null;
      moderationStatus: string;
      moderationNotes: string | null;
    } | null;
    /** Selling prices of the offer; `amount` is a decimal string. */
    prices: Array<{ currency: string; amount: string }>;
  }>;
  readiness?: AdminCampaignReadiness;
}

export interface AdminCampaignReadinessIssue {
  code: string;
  message: string;
}

export interface AdminCampaignReadiness {
  ready: boolean;
  /** Which checks ran: `submit`, `activate` or `resume`. */
  phase: string;
  blockers: AdminCampaignReadinessIssue[];
  warnings: AdminCampaignReadinessIssue[];
}

export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface AdminPayoutOverview {
  payoutRunsCount: number;
  payoutsCount: number;
  pendingApprovalRunsCount: number;
  failedPayoutsCount: number;
}

export interface AdminMoneyMetrics {
  currency: string;
  grossCurrentAmount: number;
  eligibleLedgerBalance: number;
  totalPaidOut: number;
  pendingManualAdjustmentsCount: number;
}

export interface AdminCampaignSnapshot {
  campaignId: string;
  goalAmount?: number | null;
  currentAmount: number;
  eligibleBalance: number;
  paidOrdersCount: number;
  lastPayoutAt?: string | null;
  currency: string;
}

export interface AdminPayoutRun {
  id: string;
  status: string;
  mode: string;
  scheduledFor: string;
  cutoffAt: string;
  approvedAt?: string | null;
  executedAt?: string | null;
  payouts: Array<{
    id: string;
    campaignId: string;
    amount: number;
    status: PayoutStatus;
    providerRef?: string | null;
  }>;
}

export interface AdminPayoutRunPreview {
  cutoffAt?: string;
  minimumPayoutAmount?: number;
  items: Array<{
    campaignId: string;
    campaignTitle: string;
    organizerId: string;
    eligibleBalance: number;
    currency: string;
    payoutProfileId: string;
  }>;
  totalAmount: number;
}

export interface SiteSettings {
  id: string;
  /** Null when no VAT rate has been saved yet (TTW-084). */
  vatRate: number | null;
  pricesIncludeVat: boolean;
  vatAppliesToShipping: boolean;
  currency: string;
  payoutMode: string;
  payoutCadenceDays: number;
  payoutSettlementHoldDays: number;
  minimumPayoutAmount?: number | null;
  autoRetryFailedPayouts: boolean;
  /** Seller identity printed on VAT invoices (TTW-108). Null while not set. */
  invoiceSellerLegalName?: string | null;
  invoiceSellerAddress?: string | null;
  invoiceSellerTaxNumber?: string | null;
}

export interface UpdateSiteSettingsInput {
  vatRate?: number;
  pricesIncludeVat?: boolean;
  vatAppliesToShipping?: boolean;
  currency?: CurrencyCode;
  payoutMode?: PayoutMode;
  payoutCadenceDays?: number;
  payoutSettlementHoldDays?: number;
  minimumPayoutAmount?: number | null;
  autoRetryFailedPayouts?: boolean;
  /** An empty string clears the value (TTW-108). */
  invoiceSellerLegalName?: string;
  invoiceSellerAddress?: string;
  invoiceSellerTaxNumber?: string;
}

export async function getAdminOverview(opts?: {
  dateFrom?: string;
  dateTo?: string;
  campaignId?: string;
  productId?: string;
  channel?: 'STORE' | 'FUNDRAISER';
}) {
  const params = new URLSearchParams();
  if (opts?.dateFrom) params.set('dateFrom', opts.dateFrom);
  if (opts?.dateTo) params.set('dateTo', opts.dateTo);
  if (opts?.campaignId) params.set('campaignId', opts.campaignId);
  if (opts?.productId) params.set('productId', opts.productId);
  if (opts?.channel) params.set('channel', opts.channel);
  const q = params.toString();
  const suffix = q ? `?${q}` : '';
  return apiClient.get<AdminOverview>(`/admin/analytics/overview${suffix}`);
}

/** Triggers a browser download. Uses the same cookie session as other admin calls. */
export async function downloadAdminAnalyticsCsv(opts: {
  entity: 'orders' | 'campaigns';
  dateFrom?: string;
  dateTo?: string;
  campaignId?: string;
  productId?: string;
}) {
  const params = new URLSearchParams({ entity: opts.entity });
  if (opts.dateFrom) params.set('dateFrom', opts.dateFrom);
  if (opts.dateTo) params.set('dateTo', opts.dateTo);
  if (opts.campaignId) params.set('campaignId', opts.campaignId);
  if (opts.productId) params.set('productId', opts.productId);
  const blob = await apiClient.getBlob(`/admin/analytics/export?${params.toString()}`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${opts.entity}-export-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ADMIN_ORDERS_PAGE_SIZE = 10;

export interface AdminOrdersPageParams {
  page?: number;
  limit?: number;
  status?: string;
  /** A payment status, or "attention" for every payment that did not succeed. */
  payment?: string;
  /** Only orders that need an admin (overview queue). */
  intervention?: boolean;
  q?: string;
}

/** TTW-354: one page of orders. Every filter runs on the server, across all pages. */
export async function getAdminOrdersPage(params: AdminOrdersPageParams) {
  const query = buildPageQuery({ limit: ADMIN_ORDERS_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminOrder>>(`/admin/orders?${query}`);
}

export const ADMIN_REFUNDS_PAGE_SIZE = 10;

/** TTW-367: one row of the refund list. `amount` is a decimal string. */
export interface AdminRefundRow {
  id: string;
  orderId: string;
  status: string;
  amount: string;
  currency: string;
  /** What was typed when the refund was started: `CODE: note`, or only a note. */
  reason: string | null;
  /** TTW-368: the reason code read from the start of `reason`, and the rest. */
  reasonCode: string | null;
  note: string | null;
  providerRef: string | null;
  /** TTW-370: needs attention, or in flight past the stuck delay. Decided by the API. */
  stuck: boolean;
  createdAt: string;
  updatedAt: string;
  settledAt: string | null;
  customer: {
    id: string;
    email: string;
    firstName?: string | null;
    lastName?: string | null;
  };
}

export interface AdminRefundsPageParams {
  page?: number;
  limit?: number;
  /** A refund status, or "open" for every refund still in flight. */
  status?: string;
  q?: string;
  /** First day to include, YYYY-MM-DD (Africa/Lagos). */
  from?: string;
  /** Last day to include, YYYY-MM-DD (Africa/Lagos). */
  to?: string;
  /** Only the refunds started for this reason code (TTW-369). */
  reasonCode?: string;
}

/** TTW-368: the detail of one refund. */
export interface AdminRefundDetail extends AdminRefundRow {
  /** True once Paystack holds the refund (a provider reference exists). */
  sentToProvider: boolean;
  order: {
    id: string;
    status: string;
    paymentStatus: string;
    totalAmount: string;
    currency: string;
    createdAt: string;
  };
  payment: {
    id: string;
    providerRef: string | null;
    status: string;
    amount: string;
    currency: string;
    createdAt: string;
  } | null;
  otherRefunds: Array<{
    id: string;
    status: string;
    amount: string;
    currency: string;
    createdAt: string;
  }>;
}

export async function getAdminRefund(id: string) {
  return apiClient.get<AdminRefundDetail>(`/admin/refunds/${encodeURIComponent(id)}`);
}

/** TTW-367: one page of refunds of every order. Filters run on the server, across all pages. */
export async function getAdminRefundsPage(params: AdminRefundsPageParams) {
  const query = buildPageQuery({ limit: ADMIN_REFUNDS_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminRefundRow>>(`/admin/refunds?${query}`);
}

export async function getAdminOrder(id: string) {
  return apiClient.get<AdminOrderDetail>(`/admin/orders/${id}`);
}

export async function updateAdminOrderStatus(id: string, status: string) {
  return apiClient.patch<AdminOrderDetail>(`/admin/orders/${id}`, { status });
}

export interface CreateAdminShipmentInput {
  carrierCode: string;
  serviceCode?: string;
  estimatedDeliveryAt?: string;
  privateNotes?: string;
  idempotencyKey: string;
}

export async function createAdminShipment(orderId: string, input: CreateAdminShipmentInput) {
  return apiClient.post<AdminShipment>(`/admin/orders/${orderId}/shipments`, input);
}

export interface UpdateAdminShipmentInput {
  status: string;
  idempotencyKey: string;
  trackingNumber?: string;
  trackingUrl?: string;
  exceptionCode?: string;
  customerMessage?: string;
  privateNotes?: string;
}

export async function updateAdminShipmentStatus(
  shipmentId: string,
  input: UpdateAdminShipmentInput
) {
  return apiClient.patch<AdminShipment>(`/admin/shipments/${shipmentId}`, input);
}

export async function createAdminRefund(
  id: string,
  input: { amount: number; reasonCode: string; reason?: string; idempotencyKey: string }
) {
  // The caller keeps the same key until the outcome is known, so a retry
  // reuses the same reservation (see shouldRenewRefundKey).
  return apiClient.post<{
    id: string;
    orderId: string;
    status: string;
    amount: number;
    providerRef?: string | null;
  }>(`/admin/orders/${id}/refund`, input);
}

export const ADMIN_CAMPAIGNS_PAGE_SIZE = 10;

export interface AdminCampaignsPageParams {
  page?: number;
  limit?: number;
  status?: string;
  /** Moderation queue: review, blocked or live. */
  queue?: 'review' | 'blocked' | 'live';
  /** Only campaigns that need an admin: REVIEW, PAUSED or DISABLED. */
  attention?: boolean;
  q?: string;
}

/** TTW-355: one page of campaigns. Every filter runs on the server, across all pages. */
export async function getAdminCampaignsPage(params: AdminCampaignsPageParams) {
  const query = buildPageQuery({ limit: ADMIN_CAMPAIGNS_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminCampaign>>(`/admin/campaigns?${query}`);
}

export interface AdminCampaignQueueCounts {
  review: number;
  blocked: number;
  live: number;
}

export async function getAdminCampaignQueueCounts() {
  return apiClient.get<AdminCampaignQueueCounts>('/admin/campaigns/queue-counts');
}

export interface AdminCampaignOption {
  id: string;
  title: string;
  status: AdminCampaignStatus;
}

/** Id and title of every campaign (capped by the API), for dropdowns. */
export async function getAdminCampaignOptions(status?: string) {
  const query = buildPageQuery({ status });
  return apiClient.get<AdminCampaignOption[]>(
    `/admin/campaigns/options${query ? `?${query}` : ''}`
  );
}

export async function getAdminCampaign(id: string) {
  return apiClient.get<AdminCampaignDetail>(`/admin/campaigns/${id}`);
}

export async function activateAdminCampaign(id: string) {
  return apiClient.post<AdminCampaign>(`/admin/campaigns/${id}/activate`);
}

export async function extendAdminCampaign(id: string, endDate: string) {
  return apiClient.post<AdminCampaign>(`/admin/campaigns/${id}/extend`, { endDate });
}

export async function resumeAdminCampaign(id: string) {
  return apiClient.post<AdminCampaign>(`/admin/campaigns/${id}/resume`);
}

export async function rejectAdminCampaign(id: string, rejectionReason: string, notes?: string) {
  return apiClient.post<AdminCampaign>(`/admin/campaigns/${id}/reject`, {
    rejectionReason,
    notes,
  });
}

export async function updateAdminCampaignStatus(id: string, status: string) {
  return apiClient.patch<AdminCampaign>(`/admin/campaigns/${id}/status`, {
    status,
  });
}

export async function updateAdminCampaignPayoutPolicy(
  id: string,
  payoutModeOverride: string | null
) {
  return apiClient.patch<AdminCampaign>(`/admin/campaigns/${id}/payout-policy`, {
    payoutModeOverride,
  });
}

export async function getAdminCampaignSnapshot(campaignId: string) {
  const snapshot = await apiClient.get<{
    campaignId: string;
    goalAmount?: number | null;
    currentAmountGross: number;
    eligibleBalanceLedger: number;
    paidOrdersCount: number;
    lastPayoutAt?: string | null;
    currency: string;
  }>(`/admin/analytics/campaigns/${campaignId}/snapshot`);

  return {
    campaignId: snapshot.campaignId,
    goalAmount: snapshot.goalAmount,
    currentAmount: snapshot.currentAmountGross,
    eligibleBalance: snapshot.eligibleBalanceLedger,
    paidOrdersCount: snapshot.paidOrdersCount,
    lastPayoutAt: snapshot.lastPayoutAt,
    currency: snapshot.currency,
  } satisfies AdminCampaignSnapshot;
}

export async function getAdminPayoutOverview() {
  const response = await apiClient.get<{
    payoutRunsTotal: number;
    payoutRunsPendingApproval: number;
    payoutsFailed: number;
    payoutsSucceeded: number;
  }>('/admin/analytics/payouts');

  return {
    payoutRunsCount: response.payoutRunsTotal,
    payoutsCount: response.payoutsFailed + response.payoutsSucceeded,
    pendingApprovalRunsCount: response.payoutRunsPendingApproval,
    failedPayoutsCount: response.payoutsFailed,
  } satisfies AdminPayoutOverview;
}

export async function getAdminMoneyMetrics() {
  const response = await apiClient.get<{
    campaignsGrossRaisedSum: number;
    ledgerEligibleTotal: number;
    payoutsSucceededAmount: number;
    manualAdjustmentsPendingApproval: number;
    currency: string;
  }>('/admin/analytics/money-metrics');

  return {
    currency: response.currency,
    grossCurrentAmount: response.campaignsGrossRaisedSum,
    eligibleLedgerBalance: response.ledgerEligibleTotal,
    totalPaidOut: response.payoutsSucceededAmount,
    pendingManualAdjustmentsCount: response.manualAdjustmentsPendingApproval,
  } satisfies AdminMoneyMetrics;
}

export async function previewAdminPayoutRun(cutoffAt?: string) {
  const suffix = cutoffAt ? `?cutoffAt=${encodeURIComponent(cutoffAt)}` : '';
  return apiClient.get<AdminPayoutRunPreview>(`/admin/payout-runs/preview${suffix}`);
}

export const ADMIN_PAYOUT_RUNS_PAGE_SIZE = 10;

/** TTW-355: one page of payout runs. */
export async function getAdminPayoutRunsPage(params: { page?: number; status?: string }) {
  const query = buildPageQuery({ limit: ADMIN_PAYOUT_RUNS_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminPayoutRun>>(`/admin/payout-runs?${query}`);
}

export async function getAdminPayoutRun(id: string) {
  return apiClient.get<AdminPayoutRun>(`/admin/payout-runs/${encodeURIComponent(id)}`);
}

export async function createAdminPayoutRun(input: {
  scheduledFor: string;
  cutoffAt: string;
  mode: string;
}) {
  return apiClient.post('/admin/payout-runs', input);
}

export async function approveAdminPayoutRun(id: string) {
  return apiClient.post(`/admin/payout-runs/${id}/approve`);
}

export async function executeAdminPayoutRun(id: string) {
  return apiClient.post(`/admin/payout-runs/${id}/execute`);
}

export async function retryAdminPayout(payoutId: string) {
  return apiClient.post(`/admin/payout-runs/payouts/${payoutId}/retry`);
}

export async function initiateAdminCampaignPayout(
  campaignId: string,
  amount: number,
  reason?: string
) {
  return apiClient.post(`/admin/campaigns/${campaignId}/payouts`, {
    amount,
    reason,
  });
}

export async function requestAdminManualAdjustment(
  campaignId: string,
  amount: number,
  reason: string
) {
  return apiClient.post(`/admin/campaigns/${campaignId}/payouts/manual-adjustment`, {
    amount,
    reason,
  });
}

export async function approveAdminManualAdjustment(payoutId: string, approvalReason?: string) {
  return apiClient.post(`/admin/payouts/${payoutId}/approve-manual`, {
    approvalReason,
  });
}

export async function getAdminSiteSettings() {
  return apiClient.get<SiteSettings>('/admin/site-settings');
}

export async function updateAdminSiteSettings(input: UpdateSiteSettingsInput) {
  return apiClient.patch<SiteSettings>('/admin/site-settings', input);
}

export interface AdminDirectoryUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: string;
  createdAt: string;
  emailVerifiedAt: string | null;
  /** TTW-317: the admin role of an ADMIN account (null = no permission). */
  adminRole?: { id: string; name: string } | null;
}

export async function searchAdminUsers(params?: {
  q?: string;
  take?: number;
  role?: UserRole;
  excludeRole?: UserRole;
}) {
  const sp = new URLSearchParams();
  if (params?.q?.trim()) sp.set('q', params.q.trim());
  if (params?.role) sp.set('role', params.role);
  if (params?.excludeRole) sp.set('excludeRole', params.excludeRole);
  if (params?.take != null) sp.set('take', String(params.take));
  const qs = sp.toString();
  return apiClient.get<AdminDirectoryUser[]>(`/admin/users${qs ? `?${qs}` : ''}`);
}

export async function updateAdminUserRole(userId: string, role: UserRole, reason?: string) {
  return apiClient.patch<AdminDirectoryUser>(`/admin/users/${userId}/role`, {
    role,
    ...(reason ? { reason } : {}),
  });
}

/**
 * TTW-320: removing an admin deletes their account (the API frees the email address and signs the
 * person out everywhere). It never turns an admin into another role.
 */
export async function deleteAdminAccount(userId: string) {
  return apiClient.delete<{ deleted: true }>(`/admin/users/admins/${encodeURIComponent(userId)}`);
}

export interface AdminUsersPage {
  items: AdminDirectoryUser[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const USERS_PAGE_SIZE = 10;

/** TTW-313: one page of customers and organisers (the API never returns admins here). */
export async function getAdminUsersPage(params: {
  page: number;
  q?: string;
  role?: UserRole;
  status?: 'ACTIVE' | 'SUSPENDED';
}) {
  const sp = new URLSearchParams({ page: String(params.page), limit: String(USERS_PAGE_SIZE) });
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.role) sp.set('role', params.role);
  if (params.status) sp.set('status', params.status);
  return apiClient.get<AdminUsersPage>(`/admin/users/page?${sp.toString()}`);
}

export type AdminUserDetails = components['schemas']['AdminUserDetailsDto'];

/** TTW-339: one customer or organiser account. */
export async function getAdminUserDetails(userId: string) {
  return apiClient.get<AdminUserDetails>(`/admin/users/${encodeURIComponent(userId)}`);
}

/** TTW-318: row of the Admin team table (`GET /admin/users/admins`). */
export interface AdminTeamMember {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: string;
  createdAt: string;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  /** True once the admin has set up two-factor authentication. */
  mfaEnabled: boolean;
  /** TTW-317: what the admin may do. */
  adminRole: { id: string; name: string } | null;
}

export interface AdminTeamPage {
  items: AdminTeamMember[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function teamPageQuery(params: {
  page: number;
  limit?: number;
  q?: string;
  status?: string;
}): string {
  const sp = new URLSearchParams({
    page: String(params.page),
    limit: String(params.limit ?? TEAM_PAGE_SIZE),
  });
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.status) sp.set('status', params.status);
  return sp.toString();
}

/** TTW-318: one page of admins (the Admins tab). */
export async function getAdminsPage(params: {
  page: number;
  q?: string;
  status?: 'ACTIVE' | 'SUSPENDED';
}) {
  return apiClient.get<AdminTeamPage>(`/admin/users/admins?${teamPageQuery(params)}`);
}

/**
 * TTW-316: admin invitations (API: TTW-315). Row of `GET /admin/admin-invitations`: pending,
 * unexpired invitations, newest first. The token and its digest are never returned.
 */
export interface AdminInvitation {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  reason: string;
  expiresAt: string;
  createdAt: string;
  invitedBy: { id: string; firstName: string; lastName: string } | null;
  adminRole: { id: string; name: string } | null;
}

export interface CreateAdminInvitationInput {
  email: string;
  firstName: string;
  lastName: string;
  reason: string;
  adminRoleId: string;
}

/** TTW-318: row of `GET /admin/admin-invitations/page`: an invitation plus whether its link still works. */
export interface AdminInvitationRow extends AdminInvitation {
  status: 'PENDING' | 'EXPIRED';
}

export interface AdminInvitationsPage {
  items: AdminInvitationRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** TTW-318: one page of invitations (the Invitations tab), pending and expired. */
export async function getAdminInvitationsPage(params: {
  page: number;
  limit?: number;
  q?: string;
  status?: 'PENDING' | 'EXPIRED';
}) {
  return apiClient.get<AdminInvitationsPage>(
    `/admin/admin-invitations/page?${teamPageQuery(params)}`
  );
}

export async function createAdminInvitation(input: CreateAdminInvitationInput) {
  return apiClient.post<AdminInvitation>('/admin/admin-invitations', input);
}

export async function getAdminInvitations() {
  return apiClient.get<AdminInvitation[]>('/admin/admin-invitations');
}

export async function revokeAdminInvitation(id: string) {
  return apiClient.delete<void>(`/admin/admin-invitations/${encodeURIComponent(id)}`);
}

/** TTW-317: admin roles and permissions. The API enforces them; the UI only hides. */
export interface AdminRole {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  adminCount: number;
}

export interface AdminPermissionInfo {
  code: string;
  description: string;
}

export async function getMyAdminPermissions() {
  return apiClient.get<{ permissions: string[] }>('/admin/me/permissions');
}

/** Every role with its permissions (not paged): the team screens judge who may do what with them. */
export async function getAdminRoles() {
  return apiClient.get<AdminRole[]>('/admin/roles/options');
}

export const ADMIN_ROLES_PAGE_SIZE = 10;

/** TTW-357: one page of roles, for the Roles screen. */
export async function getAdminRolesPage(params: { page?: number }) {
  const query = buildPageQuery({ limit: ADMIN_ROLES_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminRole>>(`/admin/roles?${query}`);
}

export async function getAdminPermissionCatalogue() {
  return apiClient.get<AdminPermissionInfo[]>('/admin/roles/permissions');
}

export interface AdminRoleInput {
  name: string;
  description?: string;
  permissions: string[];
}

export async function createAdminRole(input: AdminRoleInput) {
  return apiClient.post<AdminRole>('/admin/roles', input);
}

export async function updateAdminRole(id: string, input: Partial<AdminRoleInput>) {
  return apiClient.patch<AdminRole>(`/admin/roles/${encodeURIComponent(id)}`, input);
}

export async function deleteAdminRole(id: string) {
  return apiClient.delete<void>(`/admin/roles/${encodeURIComponent(id)}`);
}

export async function assignAdminRole(adminId: string, roleId: string) {
  return apiClient.put<{ id: string; adminRole: { id: string; name: string } }>(
    `/admin/admins/${encodeURIComponent(adminId)}/role`,
    { roleId }
  );
}
