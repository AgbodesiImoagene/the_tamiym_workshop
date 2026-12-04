import { CurrencyCode, ShippingRateBracketBasis, ShippingRateProvider } from '@tamiym/types';
import { apiClient } from './api';

export interface GeoState {
  code: string;
  name: string;
  isActive: boolean;
}

export interface GeoLga {
  id: string;
  stateCode: string;
  name: string;
  isActive: boolean;
}

export interface AdminShippingZoneArea {
  id: string;
  zoneId: string;
  stateCode: string;
  lgaId: string | null;
  state: {
    code: string;
    name: string;
  };
  lga: {
    id: string;
    name: string;
  } | null;
}

export interface AdminShippingZoneRule {
  id: string;
  zoneId: string;
  countryCode: string;
  matchType: string;
  matchValue: string;
  matchContext: string | null;
  isActive: boolean;
}

export interface AdminShippingRate {
  id: string;
  zoneId: string;
  provider: ShippingRateProvider;
  serviceLevel: string;
  currency: CurrencyCode;
  flatFee: number;
  priority: number;
  isActive: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  minDeliveryDays: number | null;
  maxDeliveryDays: number | null;
  /** TTW-098: what the brackets measure; null = flat fee only. */
  bracketBasis?: ShippingRateBracketBasis | null;
  brackets?: AdminShippingRateBracket[];
  /** TTW-153: true for the rate customers are offered for its service level (set on zone reads only). */
  offeredAtCheckout?: boolean;
}

/** TTW-098: from `minValue` (grams or items, inclusive) the rate charges `fee`. */
export interface AdminShippingRateBracket {
  id?: string;
  minValue: number;
  fee: number | string;
}

export interface AdminShippingZone {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  areas: AdminShippingZoneArea[];
  rules: AdminShippingZoneRule[];
  rates: AdminShippingRate[];
}

export async function getAdminShippingZones() {
  return apiClient.get<AdminShippingZone[]>('/admin/shipping-zones');
}

export interface AdminShippingZonesPage {
  items: AdminShippingZone[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** TTW-310: one page of the zone list. The detail page keeps using `getAdminShippingZones`. */
export async function getAdminShippingZonesPage(page: number, limit = ZONES_PAGE_SIZE) {
  return apiClient.get<AdminShippingZonesPage>(
    `/admin/shipping-zones/page?page=${page}&limit=${limit}`
  );
}

export const ZONES_PAGE_SIZE = 10;

export async function getAdminShippingZone(id: string) {
  return apiClient.get<AdminShippingZone>(`/admin/shipping-zones/${id}`);
}

export async function createAdminShippingZone(input: { name: string; isActive?: boolean }) {
  return apiClient.post<AdminShippingZone>('/admin/shipping-zones', input);
}

export async function updateAdminShippingZone(
  id: string,
  input: { name?: string; isActive?: boolean },
  confirmed: Confirmation | boolean = false
) {
  return apiClient.patch<AdminShippingZone>(
    `/admin/shipping-zones/${id}${acknowledge(confirmed)}`,
    input
  );
}

export async function getAdminGeoStates() {
  return apiClient.get<GeoState[]>('/admin/geo/states');
}

export async function getAdminGeoLgas(stateCode: string) {
  return apiClient.get<GeoLga[]>(`/admin/geo/states/${encodeURIComponent(stateCode)}/lgas`);
}

export async function createAdminShippingZoneArea(
  zoneId: string,
  input: { stateCode: string; lgaId?: string | null },
  confirmed: Confirmation | boolean = false
) {
  return apiClient.post<AdminShippingZoneArea>(
    `/admin/shipping-zones/${zoneId}/areas${acknowledge(confirmed)}`,
    input
  );
}

export async function createAdminShippingRate(
  zoneId: string,
  input: {
    provider?: ShippingRateProvider;
    serviceLevel?: string;
    currency?: CurrencyCode;
    flatFee: number;
    priority?: number;
    isActive?: boolean;
    effectiveFrom?: string | null;
    effectiveTo?: string | null;
    minDeliveryDays?: number | null;
    maxDeliveryDays?: number | null;
    /** TTW-303: brackets can be set when the rate is created, as when it is edited. */
    bracketBasis?: ShippingRateBracketBasis | null;
    brackets?: Array<{ minValue: number; fee: number }>;
  }
) {
  return apiClient.post<AdminShippingRate>(`/admin/shipping-zones/${zoneId}/rates`, input);
}

/** TTW-097: code of the 409 sent when a change would leave states without delivery. */
export const SHIPPING_COVERAGE_WOULD_BE_LOST = 'SHIPPING_COVERAGE_WOULD_BE_LOST';

export interface UncoveredState {
  code: string;
  name: string;
}

/** The states a 409 coverage warning names, or null when the error is something else. */
export function getUncoveredStates(error: unknown): UncoveredState[] | null {
  const body = (error as { body?: { code?: string; uncoveredStates?: UncoveredState[] } } | null)
    ?.body;
  if (body?.code !== SHIPPING_COVERAGE_WOULD_BE_LOST) return null;
  return Array.isArray(body.uncoveredStates) ? body.uncoveredStates : [];
}

/**
 * What the admin has confirmed so far: a coverage loss (TTW-097) and/or a
 * change of price for some LGAs (TTW-242). A plain `true` means the coverage
 * loss only, as before.
 */
export interface Confirmation {
  coverage: boolean;
  price: boolean;
}

export const NOT_CONFIRMED: Confirmation = { coverage: false, price: false };

const acknowledge = (confirmed: Confirmation | boolean) => {
  const c = typeof confirmed === 'boolean' ? { coverage: confirmed, price: false } : confirmed;
  const flags = [
    c.coverage ? 'acknowledgeCoverageLoss=true' : '',
    c.price ? 'acknowledgePriceChange=true' : '',
  ].filter(Boolean);
  return flags.length ? `?${flags.join('&')}` : '';
};

/** TTW-242: codes of the 409s that ask the admin to confirm a change of price. */
export const SHIPPING_EXCEPTION_NEEDS_CONFIRMATION = 'SHIPPING_EXCEPTION_NEEDS_CONFIRMATION';
export const SHIPPING_PLACES_WOULD_CHANGE_ZONE = 'SHIPPING_PLACES_WOULD_CHANGE_ZONE';

export interface PriceChangeWarning {
  code: string;
  message: string;
}

/** The warning a price-change 409 carries, or null when the error is something else. */
export function getPriceChangeWarning(error: unknown): PriceChangeWarning | null {
  const body = (error as { body?: { code?: string; message?: string } } | null)?.body;
  if (
    body?.code !== SHIPPING_EXCEPTION_NEEDS_CONFIRMATION &&
    body?.code !== SHIPPING_PLACES_WOULD_CHANGE_ZONE
  ) {
    return null;
  }
  return { code: body.code, message: body.message ?? '' };
}

export async function deleteAdminShippingZone(
  id: string,
  confirmed: Confirmation | boolean = false
) {
  return apiClient.delete<void>(`/admin/shipping-zones/${id}${acknowledge(confirmed)}`);
}

export async function deleteAdminShippingZoneArea(
  zoneId: string,
  areaId: string,
  confirmed: Confirmation | boolean = false
) {
  return apiClient.delete<void>(
    `/admin/shipping-zones/${zoneId}/areas/${areaId}${acknowledge(confirmed)}`
  );
}

export async function deleteAdminShippingRule(
  id: string,
  confirmed: Confirmation | boolean = false
) {
  return apiClient.delete<void>(`/admin/shipping-rules/${id}${acknowledge(confirmed)}`);
}

export async function updateAdminShippingRate(
  id: string,
  input: {
    serviceLevel?: string;
    flatFee?: number;
    priority?: number;
    isActive?: boolean;
    minDeliveryDays?: number | null;
    maxDeliveryDays?: number | null;
    /** TTW-098: null clears every bracket (flat fee only). */
    bracketBasis?: ShippingRateBracketBasis | null;
    /** TTW-098: the full new list; left out keeps the current brackets. */
    brackets?: Array<{ minValue: number; fee: number }>;
  },
  confirmed: Confirmation | boolean = false
) {
  return apiClient.patch<AdminShippingRate>(
    `/admin/shipping-rates/${id}${acknowledge(confirmed)}`,
    input
  );
}

export async function deleteAdminShippingRate(
  id: string,
  confirmed: Confirmation | boolean = false
) {
  return apiClient.delete<void>(`/admin/shipping-rates/${id}${acknowledge(confirmed)}`);
}
