'use client';

/* eslint-disable react-hooks/set-state-in-effect -- Selection changes intentionally reset the tier editor. */

import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { CatalogAccessNotice } from '@/components/catalog-access-notice';
import { useCatalogAccess } from '@/lib/use-catalog-access';
import {
  createAdminBulkPricing,
  deleteAdminBulkPricing,
  getAdminBulkPricing,
  getAdminProductVariants,
  updateAdminBulkPricing,
  type AdminBulkPricingTier,
} from '@/lib/pricing';
import { getAdminProductOptions } from '@/lib/products';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Pagination,
} from '@tamiym/ui';
import { CurrencyCode } from '@tamiym/types';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useClampPage, useLocalPage } from '@/lib/use-page';
import { useEffect, useMemo, useState } from 'react';

type TierFormState = {
  productId: string;
  variantId: string;
  currency: CurrencyCode;
  minQuantity: string;
  maxQuantity: string;
  pricePerUnit: string;
};

/** Select items cannot use an empty value, so "no filter" needs its own. */
const ALL_PRODUCTS = 'all';

const emptyForm: TierFormState = {
  productId: '',
  variantId: '',
  currency: CurrencyCode.NGN,
  minQuantity: '',
  maxQuantity: '',
  pricePerUnit: '',
};

function toFormState(tier: AdminBulkPricingTier): TierFormState {
  return {
    productId: tier.productId,
    variantId: tier.variantId ?? '',
    currency: tier.currency,
    minQuantity: String(tier.minQuantity),
    maxQuantity: tier.maxQuantity != null ? String(tier.maxQuantity) : '',
    pricePerUnit: String(Number(tier.pricePerUnit)),
  };
}

function formatQuantityRange(tier: AdminBulkPricingTier) {
  return tier.maxQuantity != null
    ? `${tier.minQuantity} to ${tier.maxQuantity} units`
    : `${tier.minQuantity}+ units`;
}

function TierRow({
  tier,
  selected,
  canEdit,
  onSelect,
}: {
  tier: AdminBulkPricingTier;
  selected: boolean;
  /** `pricing.manage` (TTW-323): without it the row opens a read-only view. */
  canEdit: boolean;
  onSelect: (tier: AdminBulkPricingTier) => void;
}) {
  return (
    <div
      className={`rounded-2xl border px-5 py-4 ${
        selected ? 'border-primary bg-primary-50/40' : 'border-border bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-primary">{tier.product.name}</p>
            {tier.variant ? <Badge variant="brand">{tier.variant.name}</Badge> : null}
          </div>
          <p className="text-sm text-foreground">{formatQuantityRange(tier)}</p>
          <p className="text-sm text-foreground">
            {formatAdminCurrency(Number(tier.pricePerUnit), tier.currency)} per unit
          </p>
          <p className="text-xs text-muted-foreground">Updated {formatAdminDate(tier.updatedAt)}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => onSelect(tier)}>
          {canEdit ? 'Edit' : 'View'}
        </Button>
      </div>
    </div>
  );
}

export default function AdminBulkPricingPage() {
  const queryClient = useQueryClient();
  const access = useCatalogAccess();
  const [selectedTierId, setSelectedTierId] = useState<string | null>(null);
  const [filterProductId, setFilterProductId] = useState('');
  const [form, setForm] = useState<TierFormState>(emptyForm);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { page, setPage, resetPage } = useLocalPage();
  const tiersQuery = useQuery({
    queryKey: ['admin-bulk-pricing', filterProductId, page],
    queryFn: () => getAdminBulkPricing({ page, productId: filterProductId || undefined }),
    placeholderData: keepPreviousData,
  });
  useClampPage(page, setPage, tiersQuery.data?.totalPages, tiersQuery.isPlaceholderData);
  const tiers = tiersQuery.data?.items ?? [];
  // The tier being edited is remembered: its row may be on another page.
  const [pickedTier, setPickedTier] = useState<AdminBulkPricingTier | null>(null);
  const productsQuery = useQuery({
    queryKey: ['admin-products-list'],
    queryFn: getAdminProductOptions,
  });
  const variantsQuery = useQuery({
    queryKey: ['admin-product-variants', form.productId],
    queryFn: () => getAdminProductVariants(form.productId),
    enabled: Boolean(form.productId),
  });

  const selectedTier = useMemo(
    () =>
      tiers.find((tier) => tier.id === selectedTierId) ??
      (pickedTier?.id === selectedTierId ? pickedTier : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tiersQuery.data, selectedTierId, pickedTier]
  );

  useEffect(() => {
    if (selectedTier) {
      setForm(toFormState(selectedTier));
      return;
    }
    setForm(emptyForm);
  }, [selectedTier]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (selectedTier) {
        return updateAdminBulkPricing(selectedTier.id, {
          minQuantity: Number(form.minQuantity),
          maxQuantity: form.maxQuantity ? Number(form.maxQuantity) : null,
          pricePerUnit: Number(form.pricePerUnit),
        });
      }

      return createAdminBulkPricing({
        productId: form.productId,
        variantId: form.variantId || undefined,
        currency: form.currency,
        minQuantity: Number(form.minQuantity),
        maxQuantity: form.maxQuantity ? Number(form.maxQuantity) : undefined,
        pricePerUnit: Number(form.pricePerUnit),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-bulk-pricing'] });
      setMessage(selectedTier ? 'Bulk pricing tier updated.' : 'Bulk pricing tier created.');
      setError(null);
      if (!selectedTier) {
        setForm(emptyForm);
      }
    },
    onError: (mutationError: { message?: string }) => {
      setError(mutationError.message || 'We could not save the bulk pricing tier.');
      setMessage(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminBulkPricing(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-bulk-pricing'] });
      setSelectedTierId(null);
      setForm(emptyForm);
      setMessage('Bulk pricing tier deleted.');
      setError(null);
    },
    onError: (mutationError: { message?: string }) => {
      setError(mutationError.message || 'We could not delete the bulk pricing tier.');
      setMessage(null);
    },
  });

  function beginCreate() {
    setSelectedTierId(null);
    setForm(emptyForm);
    setMessage(null);
    setError(null);
  }

  return (
    <AdminShell
      activeNav="pricing"
      title="Bulk pricing"
      description="Manage non-overlapping quantity tiers for products and variants so standard checkout can apply the right unit price."
    >
      <CatalogAccessNotice
        state={access.state}
        canChange={access.canManagePricing}
        subject="bulk pricing"
        onRetry={access.retry}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-6">
          <Card className="rounded-[1.75rem] border-border shadow-none">
            <CardHeader>
              <CardTitle>Tier list</CardTitle>
              <CardDescription>
                The API rejects overlapping ranges for the same product, variant, and currency.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="filterProduct">Filter by product</Label>
                <Select
                  value={filterProductId || ALL_PRODUCTS}
                  onValueChange={(value) => {
                    setFilterProductId(value === ALL_PRODUCTS ? '' : value);
                    resetPage();
                  }}
                >
                  <SelectTrigger id="filterProduct" className="h-11 w-full rounded-xl">
                    <SelectValue placeholder="All products" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_PRODUCTS}>All products</SelectItem>
                    {(productsQuery.data ?? []).map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {tiersQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading bulk pricing tiers...</p>
              ) : tiersQuery.isError ? (
                <p className="text-sm text-red-700">We could not load bulk pricing right now.</p>
              ) : tiers.length > 0 ? (
                <>
                  {tiers.map((tier) => (
                    <TierRow
                      key={tier.id}
                      tier={tier}
                      selected={tier.id === selectedTierId}
                      canEdit={access.canManagePricing}
                      onSelect={(item) => {
                        setSelectedTierId(item.id);
                        setPickedTier(item);
                        setMessage(null);
                        setError(null);
                      }}
                    />
                  ))}
                  {tiersQuery.data ? (
                    <div className="overflow-hidden rounded-2xl border border-border">
                      <Pagination
                        label="Bulk pricing tiers"
                        page={tiersQuery.data.page}
                        totalPages={tiersQuery.data.totalPages}
                        total={tiersQuery.data.total}
                        limit={tiersQuery.data.limit}
                        noun="tier"
                        busy={tiersQuery.isFetching}
                        onPageChange={setPage}
                      />
                    </div>
                  ) : null}
                </>
              ) : (
                <EmptyState
                  title="No tiers yet"
                  description="Create the first bulk tier to unlock volume-based unit pricing."
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {access.canManagePricing || selectedTier ? (
            <Card className="rounded-[1.75rem] border-border shadow-none">
              <CardHeader>
                <CardTitle>
                  {access.canManagePricing
                    ? selectedTier
                      ? 'Edit tier'
                      : 'Create tier'
                    : 'Tier details'}
                </CardTitle>
                <CardDescription>
                  Product, variant, and currency are fixed after creation. Editing only changes the
                  quantity range and price.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <fieldset
                  disabled={!access.canManagePricing}
                  className="min-w-0 space-y-4 border-0 p-0"
                >
                  <div className="space-y-2">
                    <Label htmlFor="productId">Product</Label>
                    <Select
                      value={form.productId}
                      disabled={Boolean(selectedTier)}
                      onValueChange={(val) =>
                        setForm((current) => ({
                          ...current,
                          productId: val,
                          variantId: '',
                        }))
                      }
                    >
                      <SelectTrigger id="productId" className="h-11 w-full rounded-xl">
                        <SelectValue placeholder="Select product" />
                      </SelectTrigger>
                      <SelectContent>
                        {(productsQuery.data ?? []).map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="variantId">Variant (optional)</Label>
                    <Select
                      value={form.variantId}
                      disabled={Boolean(selectedTier) || !form.productId}
                      onValueChange={(val) =>
                        setForm((current) => ({ ...current, variantId: val }))
                      }
                    >
                      <SelectTrigger id="variantId" className="h-11 w-full rounded-xl">
                        <SelectValue placeholder="Product-level tier" />
                      </SelectTrigger>
                      <SelectContent>
                        {(variantsQuery.data ?? []).map((variant) => (
                          <SelectItem key={variant.id} value={variant.id}>
                            {variant.name} ({variant.sku})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="currency">Currency</Label>
                    <Select
                      value={form.currency}
                      disabled={Boolean(selectedTier)}
                      onValueChange={(val) =>
                        setForm((current) => ({
                          ...current,
                          currency: val as CurrencyCode,
                        }))
                      }
                    >
                      <SelectTrigger id="currency" className="h-11 w-full rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={CurrencyCode.NGN}>NGN</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="minQuantity">Min quantity</Label>
                      <Input
                        id="minQuantity"
                        type="number"
                        min="1"
                        value={form.minQuantity}
                        onChange={(event) =>
                          setForm((current) => ({ ...current, minQuantity: event.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="maxQuantity">Max quantity</Label>
                      <Input
                        id="maxQuantity"
                        type="number"
                        min="1"
                        value={form.maxQuantity}
                        onChange={(event) =>
                          setForm((current) => ({ ...current, maxQuantity: event.target.value }))
                        }
                        placeholder="Leave blank for open-ended"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="pricePerUnit">Price per unit</Label>
                    <Input
                      id="pricePerUnit"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.pricePerUnit}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, pricePerUnit: event.target.value }))
                      }
                    />
                  </div>
                </fieldset>

                {access.canManagePricing ? (
                  <div className="flex flex-col gap-3">
                    <Button
                      className="w-full"
                      disabled={
                        saveMutation.isPending ||
                        !form.productId ||
                        !form.minQuantity ||
                        !form.pricePerUnit
                      }
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        saveMutation.mutate();
                      }}
                    >
                      {saveMutation.isPending
                        ? 'Saving...'
                        : selectedTier
                          ? 'Save tier'
                          : 'Create tier'}
                    </Button>
                    <Button variant="ghost" className="w-full" onClick={beginCreate}>
                      Clear form
                    </Button>
                    {selectedTier ? (
                      <Button
                        variant="destructive"
                        className="w-full"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          setMessage(null);
                          setError(null);
                          deleteMutation.mutate(selectedTier.id);
                        }}
                      >
                        {deleteMutation.isPending ? 'Deleting...' : 'Delete tier'}
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
                {error ? <p className="text-sm text-red-700">{error}</p> : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </AdminShell>
  );
}
