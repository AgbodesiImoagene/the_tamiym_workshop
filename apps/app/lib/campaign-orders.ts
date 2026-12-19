import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient } from './api';

/** One order of the organiser's campaign: no buyer personal data (the API redacts it, TTW-139). */
export interface CampaignOrder {
  id: string;
  status: string;
  paymentStatus: string;
  currency: string;
  /** Decimal amounts arrive as strings. */
  totalAmount: string | number;
  createdAt: string;
  items: {
    id: string;
    quantity: number;
    product: { id: string; name: string; slug: string };
  }[];
}

export const CAMPAIGN_ORDERS_PAGE_SIZE = 20;

/** Sales figures of the whole campaign, not of one page. Paid orders only. */
export interface CampaignOrdersSummary {
  paidOrders: number;
  itemsSold: number;
  /** Decimal amount as a string. */
  paidTotal: string;
  currency: string;
}

export interface CampaignOrdersPage extends Page<CampaignOrder> {
  summary: CampaignOrdersSummary;
}

export async function getCampaignOrders(campaignId: string, page: number) {
  return apiClient.get<CampaignOrdersPage>(
    `/campaigns/${campaignId}/orders?${buildPageQuery({ page, limit: CAMPAIGN_ORDERS_PAGE_SIZE })}`
  );
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  PAID: 'Paid',
  PENDING_PAYMENT: 'Waiting for payment',
  PROCESSING: 'Being prepared',
  FULFILLED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  DRAFT: 'Draft',
  PARTIALLY_REFUNDED: 'Partly refunded',
  REFUNDED: 'Refunded',
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status.replaceAll('_', ' ').toLowerCase();
}
