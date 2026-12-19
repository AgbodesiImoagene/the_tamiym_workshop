import { CampaignStatus, OrderStatus, PaymentStatus } from '@tamiym/types';
import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient } from './api';

export interface CustomerOrderListItem {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  currency: string;
  createdAt: string;
  expiresAt?: string | null;
  items: Array<{
    id: string;
    quantity: number;
    productNameSnapshot: string;
    variantDisplaySnapshot: string;
    snapshotSource: string;
    unitFinalPrice: number;
    /** Photo of the ordered product and colour (TTW-308); null when there is none. */
    imageUrl?: string | null;
  }>;
}

/** @deprecated Prefer CustomerOrderListItem — kept for transitional imports. */
export type CustomerOrder = CustomerOrderListItem;

export interface CustomerCampaign {
  id: string;
  title: string;
  slug: string;
  status: CampaignStatus;
  goalAmount?: number | null;
  currentAmount?: number | null;
  currency: string;
  createdAt: string;
}

/** Three cards per row on wide screens: four full rows per page. */
export const CUSTOMER_ORDERS_PAGE_SIZE = 12;
export const CUSTOMER_CAMPAIGNS_PAGE_SIZE = 10;

/** TTW-356: one page of my orders, newest first. */
export async function getCustomerOrdersPage(params: { page?: number }) {
  const query = buildPageQuery({ limit: CUSTOMER_ORDERS_PAGE_SIZE, ...params });
  return apiClient.get<Page<CustomerOrderListItem>>(`/orders?${query}`);
}

export interface CustomerOrderSummary {
  placedCount: number;
  deliveredCount: number;
  pendingCount: number;
  latestPlaced: CustomerOrderListItem | null;
}

/** TTW-356: the Home page figures, counted by the API over every order. */
export async function getCustomerOrderSummary() {
  return apiClient.get<CustomerOrderSummary>('/orders/summary');
}

/** TTW-356: one page of my campaigns, newest first. */
export async function getCustomerCampaignsPage(params: { page?: number }) {
  const query = buildPageQuery({ limit: CUSTOMER_CAMPAIGNS_PAGE_SIZE, ...params });
  return apiClient.get<Page<CustomerCampaign>>(`/campaigns?${query}`);
}

export interface CustomerCampaignSummary {
  total: number;
  totalRaised: number;
  currency: string;
}

export async function getCustomerCampaignSummary() {
  return apiClient.get<CustomerCampaignSummary>('/campaigns/summary');
}
