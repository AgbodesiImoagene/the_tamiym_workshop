import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient } from './api';

export interface DashboardProduct {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  category?: {
    id: string;
    name: string;
    slug: string;
  } | null;
  prices: Array<{
    amount: number;
    currency: string;
    compareAt?: number | null;
  }>;
  productImageRoles: Array<{
    image: {
      id?: string;
      url?: string | null;
      altText?: string | null;
    } | null;
  }>;
  /** List card summary (TTW-204). Absent on the detail endpoint. */
  colors?: Array<{ code: string; name: string; hex: string | null }>;
  /** Badges an admin sets on the product (TTW-267). Display only. */
  isBestSeller?: boolean;
  expressProduction?: boolean;
  /** For example "S-5XL"; `null` when the product has no sizes. */
  sizeRange?: string | null;
  /** Product-level bulk tier with the lowest unit price; display only. */
  bulkTier?: { minQuantity: number; pricePerUnit: number } | null;
}

/** A volume price (TTW-269). Display only: the server quote gives the price. */
export interface BulkPricingTier {
  minQuantity: number;
  /** `null` for a tier without an upper limit. */
  maxQuantity: number | null;
  pricePerUnit: number;
  currency: string;
}

export interface DashboardProductDetail extends DashboardProduct {
  likeCount?: number;
  /** Product-level tiers, lowest quantity first. */
  bulkPricingTiers?: BulkPricingTier[];
  resolvedBasePrice?: number | null;
  resolvedBaseCompareAt?: number | null;
  resolvedCurrency?: string;
  /** Display images; `variantId` ties an image to one variant (and so to a colour). */
  images: Array<{
    id: string;
    variantId?: string | null;
    url?: string | null;
    altText?: string | null;
  }>;
  variants: Array<{
    id: string;
    name: string;
    sku: string;
    isAvailable: boolean;
    inStock: boolean;
    availableQuantity?: number | null;
    resolvedPrice?: number | null;
    resolvedCompareAt?: number | null;
    resolvedCurrency: string;
    /** The variant's own tiers; when not empty they replace the product tiers. */
    bulkPricingTiers?: BulkPricingTier[];
    optionValues: Array<{
      option: {
        code: string;
        name: string;
      };
      optionValue: {
        valueCode: string;
        displayName: string;
        /** Free JSON set by the admin; a colour keeps its swatch in `hex`. */
        metadata?: unknown;
      };
    }>;
  }>;
}

export interface DashboardCategory {
  id: string;
  name: string;
  slug: string;
}

export interface DashboardProductsParams {
  categorySlug?: string;
  /** A part of the product name, any case: "Class" finds "Classic Tee" (TTW-307). */
  nameContains?: string;
  /** Products to return, 1 to 50. */
  limit?: number;
}

export async function getDashboardCategories() {
  return apiClient.get<DashboardCategory[]>('/categories');
}

/** TTW-356: one page of the catalogue, with the total, for the product list. */
export async function getDashboardProductsPage(
  params: DashboardProductsParams & { page?: number } = {}
) {
  const query = buildPageQuery({
    page: params.page,
    limit: params.limit,
    categorySlug: params.categorySlug,
    nameContains: params.nameContains?.trim(),
  });
  return apiClient.get<Page<DashboardProduct>>(query ? `/products?${query}` : '/products');
}

/** The first products of a view (related products, start-from cards): no total needed. */
export async function getDashboardProducts(params: DashboardProductsParams = {}) {
  const { items } = await getDashboardProductsPage({ ...params, limit: params.limit ?? 20 });
  return items;
}

const ALL_PRODUCTS_PAGE_SIZE = 50; // the API maximum
const ALL_PRODUCTS_MAX_PAGES = 100; // bounds the read at 5,000 products

/** Every product, read page by page. Fails if any page fails. */
export async function getAllDashboardProducts() {
  const all: DashboardProduct[] = [];
  for (let page = 1; page <= ALL_PRODUCTS_MAX_PAGES; page += 1) {
    const batch = await getDashboardProductsPage({ limit: ALL_PRODUCTS_PAGE_SIZE, page });
    all.push(...batch.items);
    if (page >= batch.totalPages) break;
  }
  return all;
}

export async function getDashboardProductDetail(productId: string) {
  return apiClient.get<DashboardProductDetail>(`/products/${productId}`);
}

/** The like of the signed-in user on one product, with the count of all likes. */
export interface ProductLikeState {
  productId: string;
  likedByMe: boolean;
  likeCount: number;
}

export async function getProductLike(productId: string) {
  return apiClient.get<ProductLikeState>(`/products/${productId}/like`);
}

/** Idempotent: liking twice changes nothing. */
export async function likeProduct(productId: string) {
  return apiClient.put<ProductLikeState>(`/products/${productId}/like`);
}

/** Idempotent: removing a like that does not exist changes nothing. */
export async function unlikeProduct(productId: string) {
  return apiClient.delete<ProductLikeState>(`/products/${productId}/like`);
}
