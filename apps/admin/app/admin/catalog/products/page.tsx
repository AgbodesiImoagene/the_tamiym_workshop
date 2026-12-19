'use client';

import { AdminShell } from '@/components/admin-shell';
import { CatalogAccessNotice } from '@/components/catalog-access-notice';
import { CatalogTabs } from '@/components/catalog-tabs';
import {
  getAdminCategoryOptions,
  getAdminProductsPage,
  type AdminProductSummary,
} from '@/lib/products';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useClampPage, useLocalPage } from '@/lib/use-page';
import { useCatalogAccess } from '@/lib/use-catalog-access';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Pagination,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tamiym/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

const ALL = 'all';

const STATUS_BADGE: Record<
  string,
  { variant: 'brand' | 'accent' | 'neutral' | 'danger'; label: string }
> = {
  ACTIVE: { variant: 'accent', label: 'Active' },
  DRAFT: { variant: 'neutral', label: 'Draft' },
  ARCHIVED: { variant: 'danger', label: 'Archived' },
};

function ProductRow({ product }: { product: AdminProductSummary }) {
  const badge = STATUS_BADGE[product.status] ?? {
    variant: 'neutral' as const,
    label: product.status,
  };
  const thumbUrl =
    product.thumbnailUrl ??
    `https://placehold.co/56x56/f3f4f6/9ca3af?text=${encodeURIComponent(product.name[0] ?? '?')}`;

  return (
    <div
      data-testid="product-row"
      className="flex items-center gap-4 rounded-2xl border border-border bg-white px-5 py-4 shadow-xs transition-shadow hover:shadow-sm"
    >
      <Link
        href={`/admin/catalog/products/${product.id}`}
        aria-hidden="true"
        tabIndex={-1}
        className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gray-100"
      >
        <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/catalog/products/${product.id}`}
            className="truncate text-sm font-semibold text-foreground hover:underline"
          >
            {product.name}
          </Link>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {product.slug}
          {product.category ? ` · ${product.category.name}` : ''}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {product._count.views} view{product._count.views !== 1 ? 's' : ''} ·{' '}
          {product._count.variants} variant{product._count.variants !== 1 ? 's' : ''}
        </p>
      </div>

      <Link href={`/admin/catalog/products/${product.id}`}>
        <Button variant="secondary" size="sm">
          Edit product
        </Button>
      </Link>
    </div>
  );
}

export default function AdminCatalogProductsPage() {
  const access = useCatalogAccess();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(ALL);
  const [categoryId, setCategoryId] = useState(ALL);
  const { page, setPage, resetPage } = useLocalPage();
  const needle = useDebouncedValue(search.trim());

  const productsQuery = useQuery({
    queryKey: ['admin-products-full', { needle, status, categoryId, page }],
    queryFn: () =>
      getAdminProductsPage({
        page,
        q: needle || undefined,
        status: status === ALL ? undefined : status,
        categoryId: categoryId === ALL ? undefined : categoryId,
      }),
    placeholderData: keepPreviousData,
  });
  useClampPage(page, setPage, productsQuery.data?.totalPages, productsQuery.isPlaceholderData);
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', 'options'],
    queryFn: getAdminCategoryOptions,
  });

  const visible = productsQuery.data?.items ?? [];
  const categories = categoriesQuery.data ?? [];
  const filtering = needle !== '' || status !== ALL || categoryId !== ALL;

  function clearFilters() {
    setSearch('');
    setStatus(ALL);
    setCategoryId(ALL);
    resetPage();
  }

  return (
    <AdminShell
      activeNav="catalog"
      title="Products"
      description="Manage the products customers can design and order."
    >
      <CatalogTabs active="products" />
      <CatalogAccessNotice
        state={access.state}
        canChange={access.canManageCatalog}
        subject="products"
        onRetry={access.retry}
      />
      <div
        role="toolbar"
        aria-label="Product list tools"
        className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
          <Input
            type="search"
            aria-label="Search products"
            placeholder="Search by name or slug"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
            className="sm:max-w-xs"
          />
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value);
              resetPage();
            }}
          >
            <SelectTrigger aria-label="Status" className="sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="DRAFT">Draft</SelectItem>
              <SelectItem value="ARCHIVED">Archived</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={categoryId}
            onValueChange={(value) => {
              setCategoryId(value);
              resetPage();
            }}
          >
            <SelectTrigger aria-label="Category" className="sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categories.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {access.canManageCatalog ? (
          <div className="flex gap-3">
            <Link href="/admin/catalog/categories">
              <Button variant="secondary">New category</Button>
            </Link>
            <Link href="/admin/catalog/products/new">
              <Button>New product</Button>
            </Link>
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        {productsQuery.isLoading ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              Loading products…
            </CardContent>
          </Card>
        ) : productsQuery.isError ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-red-600">
              Failed to load products. Check your connection and try again.
            </CardContent>
          </Card>
        ) : productsQuery.data?.total === 0 && !filtering ? (
          <EmptyState
            title="No products yet"
            description={
              access.canManageCatalog
                ? 'Use New product above to create the first one.'
                : 'No products have been created yet.'
            }
          />
        ) : visible.length === 0 ? (
          <EmptyState
            title="No product matches these filters"
            description="Try another search or remove a filter."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            {visible.map((product) => (
              <ProductRow key={product.id} product={product} />
            ))}
            {productsQuery.data ? (
              <div className="overflow-hidden rounded-2xl border border-black/8">
                <Pagination
                  label="Products"
                  page={productsQuery.data.page}
                  totalPages={productsQuery.data.totalPages}
                  total={productsQuery.data.total}
                  limit={productsQuery.data.limit}
                  noun="product"
                  busy={productsQuery.isFetching}
                  onPageChange={setPage}
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </AdminShell>
  );
}
