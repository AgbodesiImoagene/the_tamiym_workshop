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

export async function getCampaignOrders(campaignId: string) {
  return apiClient.get<CampaignOrder[]>(`/campaigns/${campaignId}/orders`);
}

export interface CampaignOrdersSummary {
  paidOrders: number;
  itemsSold: number;
  paidTotal: number;
  currency: string;
}

/** Sales figures count paid orders only: unpaid or cancelled ones are not money raised. */
export function summarizeCampaignOrders(orders: CampaignOrder[]): CampaignOrdersSummary {
  const paid = orders.filter((o) => o.paymentStatus === 'SUCCEEDED');
  return {
    paidOrders: paid.length,
    itemsSold: paid.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0),
    paidTotal: paid.reduce((sum, o) => sum + Number(o.totalAmount), 0),
    currency: orders[0]?.currency ?? 'NGN',
  };
}
