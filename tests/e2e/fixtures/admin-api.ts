import { request, type APIRequestContext } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { originForSurface } from './api';
import { urls } from './identities';

const authDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../.auth');

/**
 * API client acting as the seeded admin, for creating and removing the data a
 * test needs through the real admin routes (no mocks).
 *
 * It reuses the admin session saved by the setup project. Admin writes need the
 * surface CSRF token in `X-CSRF-Token`; `auth/me` returns it for the session.
 */
export async function createAdminApi(): Promise<APIRequestContext> {
  const bootstrap = await request.newContext({
    baseURL: `${urls.api}/v1/`,
    storageState: path.join(authDir, 'admin.json'),
    extraHTTPHeaders: { Accept: 'application/json', Origin: originForSurface('ADMIN') },
  });
  let csrfToken: string | undefined;
  let state: Awaited<ReturnType<APIRequestContext['storageState']>>;
  try {
    const me = await bootstrap.get('auth/me');
    if (!me.ok()) {
      throw new Error(`Admin session is not valid: auth/me returned ${me.status()}`);
    }
    csrfToken = ((await me.json()) as { csrf_token?: string }).csrf_token;
    if (!csrfToken) throw new Error('auth/me returned no csrf_token for the admin session');
    state = await bootstrap.storageState();
  } finally {
    await bootstrap.dispose();
  }

  return request.newContext({
    baseURL: `${urls.api}/v1/`,
    storageState: state,
    extraHTTPHeaders: {
      Accept: 'application/json',
      Origin: originForSurface('ADMIN'),
      'X-CSRF-Token': csrfToken,
    },
  });
}

export interface TestShippingZone {
  id: string;
  name: string;
}

/** Creates a shipping zone through `POST /admin/shipping-zones`. */
export async function createShippingZone(
  admin: APIRequestContext,
  name: string
): Promise<TestShippingZone> {
  const res = await admin.post('admin/shipping-zones', { data: { name, isActive: true } });
  if (!res.ok()) {
    throw new Error(`Creating shipping zone "${name}" failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { id: string };
  return { id: body.id, name };
}

/** Removes a zone (and, by cascade, its areas) through `DELETE /admin/shipping-zones/:id`. */
export async function deleteShippingZone(admin: APIRequestContext, id: string): Promise<void> {
  // Cleanup is deliberate: acknowledge the coverage warning (TTW-097) and the
  // change of price of an LGA that falls back to its state's zone (TTW-242).
  const res = await admin.delete(
    `admin/shipping-zones/${id}?acknowledgeCoverageLoss=true&acknowledgePriceChange=true`
  );
  // 404: already gone (the test removed it). Anything else is a real cleanup failure.
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`Deleting shipping zone ${id} failed: ${res.status()} ${await res.text()}`);
  }
}

/** The areas the zone has right now, read from the real API. */
export async function listZoneAreas(admin: APIRequestContext, zoneId: string): Promise<unknown[]> {
  const res = await admin.get(`admin/shipping-zones/${zoneId}/areas`);
  if (!res.ok()) {
    throw new Error(`Listing areas of zone ${zoneId} failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as unknown[];
}

/** The code of the state called `name`, from the real admin geo list. */
export async function stateCodeByName(admin: APIRequestContext, name: string): Promise<string> {
  const res = await admin.get('admin/geo/states');
  if (!res.ok()) {
    throw new Error(`Listing states failed: ${res.status()} ${await res.text()}`);
  }
  const states = (await res.json()) as Array<{ code: string; name: string }>;
  const state = states.find((candidate) => candidate.name === name);
  if (!state) throw new Error(`State "${name}" is not in the test database`);
  return state.code;
}

/** Maps a whole state to the zone (`POST /admin/shipping-zones/:id/areas`). */
export async function addZoneArea(
  admin: APIRequestContext,
  zoneId: string,
  stateCode: string
): Promise<void> {
  const res = await admin.post(`admin/shipping-zones/${zoneId}/areas`, { data: { stateCode } });
  if (!res.ok()) {
    throw new Error(`Adding area ${stateCode} failed: ${res.status()} ${await res.text()}`);
  }
}

/** Adds an active flat rate to the zone (`POST /admin/shipping-zones/:id/rates`). */
export async function addZoneRate(
  admin: APIRequestContext,
  zoneId: string,
  flatFee: number
): Promise<{ id: string }> {
  const res = await admin.post(`admin/shipping-zones/${zoneId}/rates`, {
    data: { serviceLevel: 'STANDARD', currency: 'NGN', flatFee, priority: 100 },
  });
  if (!res.ok()) {
    throw new Error(`Adding rate failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as { id: string };
}

/** The rates the zone has right now, read from the real API. */
export async function listZoneRates(
  admin: APIRequestContext,
  zoneId: string
): Promise<
  Array<{
    id: string;
    flatFee: string | number;
    bracketBasis?: string | null;
    brackets?: Array<{ minValue: number; fee: string | number }>;
  }>
> {
  const res = await admin.get(`admin/shipping-zones/${zoneId}/rates`);
  if (!res.ok()) {
    throw new Error(`Listing rates of zone ${zoneId} failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as Array<{
    id: string;
    flatFee: string | number;
    bracketBasis?: string | null;
    brackets?: Array<{ minValue: number; fee: string | number }>;
  }>;
}

/** The site settings the admin form edits (`GET`/`PATCH /admin/site-settings`). */
export interface SiteSettingsValues {
  vatRate: number;
  pricesIncludeVat: boolean;
  vatAppliesToShipping: boolean;
  currency: string;
  payoutMode: string;
  payoutCadenceDays: number;
  payoutSettlementHoldDays: number;
  minimumPayoutAmount: number | null;
  autoRetryFailedPayouts: boolean;
  /** TTW-108: seller identity for invoices. An empty string means not set. */
  invoiceSellerLegalName: string;
  invoiceSellerAddress: string;
  invoiceSellerTaxNumber: string;
}

/** Reads the one global settings row through `GET /admin/site-settings`. */
export async function readSiteSettings(admin: APIRequestContext): Promise<SiteSettingsValues> {
  const res = await admin.get('admin/site-settings');
  if (!res.ok()) {
    throw new Error(`Reading site settings failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as Omit<
    SiteSettingsValues,
    'invoiceSellerLegalName' | 'invoiceSellerAddress' | 'invoiceSellerTaxNumber'
  > &
    Record<
      'invoiceSellerLegalName' | 'invoiceSellerAddress' | 'invoiceSellerTaxNumber',
      string | null
    >;
  if (body.vatRate === null || body.vatRate === undefined) {
    throw new Error('Site settings have no VAT rate: run seed:e2e before the settings spec');
  }
  return {
    vatRate: body.vatRate,
    pricesIncludeVat: body.pricesIncludeVat,
    vatAppliesToShipping: body.vatAppliesToShipping,
    currency: body.currency,
    payoutMode: body.payoutMode,
    payoutCadenceDays: body.payoutCadenceDays,
    payoutSettlementHoldDays: body.payoutSettlementHoldDays,
    minimumPayoutAmount: body.minimumPayoutAmount,
    autoRetryFailedPayouts: body.autoRetryFailedPayouts,
    invoiceSellerLegalName: body.invoiceSellerLegalName ?? '',
    invoiceSellerAddress: body.invoiceSellerAddress ?? '',
    invoiceSellerTaxNumber: body.invoiceSellerTaxNumber ?? '',
  };
}

/**
 * Writes the given values back through `PATCH /admin/site-settings`.
 * A failure throws: a settings row left changed would shift the totals of the
 * checkout and payout specs that read it.
 */
export async function restoreSiteSettings(
  admin: APIRequestContext,
  values: SiteSettingsValues
): Promise<void> {
  const res = await admin.patch('admin/site-settings', { data: values });
  if (!res.ok()) {
    throw new Error(`Restoring site settings failed: ${res.status()} ${await res.text()}`);
  }
}
