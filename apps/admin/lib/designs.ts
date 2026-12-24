import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient } from './api';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'FLAGGED';

export interface DesignUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

export interface DesignProduct {
  id: string;
  name: string;
  slug: string;
}

export interface DesignView {
  id: string;
  productViewId: string;
  isUsed: boolean;
  layerCount: number;
}

export interface AdminDesign {
  id: string;
  name: string;
  thumbnailUrl: string | null;
  moderationStatus: ModerationStatus;
  moderationNotes: string | null;
  createdAt: string;
  updatedAt: string;
  shareToken: string | null;
  user: DesignUser;
  product: DesignProduct | null;
}

export interface AdminDesignDetail extends AdminDesign {
  designData: unknown;
  views: DesignView[];
}

export const MODERATION_STATUS_LABELS: Record<ModerationStatus, string> = {
  PENDING: 'Pending review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  FLAGGED: 'Flagged for review',
};

export const MODERATION_STATUS_BADGE: Record<
  ModerationStatus,
  { variant: 'brand' | 'accent' | 'neutral' | 'danger'; label: string }
> = {
  PENDING: { variant: 'neutral', label: 'Pending' },
  APPROVED: { variant: 'accent', label: 'Approved' },
  REJECTED: { variant: 'danger', label: 'Rejected' },
  FLAGGED: { variant: 'brand', label: 'Flagged' },
};

// ─── API Helpers ──────────────────────────────────────────────────────────────

export const ADMIN_DESIGNS_PAGE_SIZE = 10;

/** TTW-355: one page of designs, filtered by moderation status on the server. */
export async function getAdminDesigns(params: { page?: number; status?: ModerationStatus }) {
  const query = buildPageQuery({ limit: ADMIN_DESIGNS_PAGE_SIZE, ...params });
  return apiClient.get<Page<AdminDesign>>(`/admin/designs?${query}`);
}

export async function getAdminDesign(id: string) {
  return apiClient.get<AdminDesignDetail>(`/admin/designs/${id}`);
}

export async function moderateDesign(
  id: string,
  status: 'APPROVED' | 'REJECTED' | 'FLAGGED',
  notes?: string | null,
  reasonForOwner?: string
) {
  return apiClient.patch<AdminDesignDetail>(`/admin/designs/${id}/moderation`, {
    status,
    notes,
    // TTW-394: what the owner reads in the rejection e-mail; only sent with a rejection.
    ...(reasonForOwner === undefined ? {} : { reasonForOwner }),
  });
}
