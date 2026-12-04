'use client';

import { ProductCard } from '@/components/product-card';
import { ProductImagePlaceholder } from '@/components/product-image-placeholder';
import { getDashboardCategories, getDashboardProducts } from '@/lib/products';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button, Tabs, TabsList, TabsTrigger } from '@tamiym/ui';
import { useCurrentUser } from '@/lib/current-user';

// Not a valid slug, so it can never collide with a real category.
const ALL_CATEGORIES = '__all__';
const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;

const previewCards = [
  { name: 'Classic Tee', subtitle: 'Preview while catalog is being published' },
  { name: 'Premium Polo', subtitle: 'Preview while catalog is being published' },
  { name: 'Workshop Hoodie', subtitle: 'Preview while catalog is being published' },
];

export default function DashboardProductsPage() {
  const { user } = useCurrentUser();
  const [activeCategory, setActiveCategory] = useState<string>(ALL_CATEGORIES);
  const [page, setPage] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  // One request per pause in typing, not one per key. A new search starts again at page 1.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      if (next === search) return;
      setSearch(next);
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  const categoriesQuery = useQuery({
    queryKey: ['dashboard-categories'],
    queryFn: getDashboardCategories,
    enabled: !!user,
  });

  const categorySlug = activeCategory === ALL_CATEGORIES ? undefined : activeCategory;

  // The API returns no total: ask for one extra product to know whether a next page exists.
  const productsQuery = useQuery({
    queryKey: ['dashboard-products', categorySlug ?? ALL_CATEGORIES, search, page],
    queryFn: () =>
      getDashboardProducts({
        categorySlug,
        nameContains: search || undefined,
        limit: PAGE_SIZE + 1,
        offset: page * PAGE_SIZE,
      }),
    enabled: !!user,
    placeholderData: keepPreviousData,
  });

  const fetchedProducts = productsQuery.data ?? [];
  const filteredProducts = fetchedProducts.slice(0, PAGE_SIZE);
  const hasNextPage = fetchedProducts.length > PAGE_SIZE;

  const selectCategory = (value: string) => {
    setActiveCategory(value);
    setPage(0);
  };

  return (
    <>
      <div className="mt-10 space-y-8 lg:mt-0">
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-[32px] font-bold tracking-[-0.02em] text-[rgba(0,0,0,0.86)]">
              Product List
            </h1>
            <Link
              href="/dashboard/cart"
              className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-black"
            >
              View cart
            </Link>
          </div>

          <div className="relative max-w-md">
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search by product name"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="h-11 w-full rounded-full border border-black/15 bg-white px-5 text-sm text-black placeholder:text-black/50 focus:border-[#1e39d2] focus:outline-none"
            />
          </div>

          <div className="overflow-x-auto border-b border-black/10 pb-1">
            <Tabs value={activeCategory} onValueChange={selectCategory}>
              <TabsList
                variant="line"
                className="h-auto w-auto justify-start rounded-none bg-transparent px-0 pb-0"
              >
                {[
                  { id: ALL_CATEGORIES, name: 'All', slug: ALL_CATEGORIES },
                  ...(categoriesQuery.data ?? []),
                ].map((category) => (
                  <TabsTrigger
                    key={category.id}
                    value={category.slug}
                    className="rounded-none border-x-0 border-t-0 pb-2 pt-1 text-sm font-medium whitespace-nowrap data-active:border-b-[4px] data-active:border-[#1e39d2] data-active:bg-transparent data-active:text-[#1e39d2] data-active:shadow-none"
                  >
                    {category.name}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          {categoriesQuery.isError ? (
            <p className="text-sm text-red-700">We could not load the categories.</p>
          ) : null}
        </div>

        {productsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading products...</p>
        ) : productsQuery.isError ? (
          <p className="text-sm text-red-700">We could not load your product catalogue.</p>
        ) : filteredProducts.length > 0 ? (
          <div className="space-y-8">
            <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  imageSizes="(min-width: 1280px) 305px, (min-width: 768px) 45vw, 100vw"
                />
              ))}
            </div>
            {page > 0 || hasNextPage ? (
              <nav aria-label="Pagination" className="flex items-center justify-center gap-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={page === 0}
                  onClick={() => setPage((current) => current - 1)}
                >
                  Previous page
                </Button>
                <span className="text-sm text-muted-foreground">Page {page + 1}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!hasNextPage}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next page
                </Button>
              </nav>
            ) : null}
          </div>
        ) : search || activeCategory !== ALL_CATEGORIES || page > 0 ? (
          <div className="rounded-[24px] border border-dashed border-black/20 bg-[#f8fbff] px-5 py-4 text-sm text-black/70">
            {page > 0
              ? 'There are no more products on this page.'
              : search
                ? `No products match "${search}".`
                : 'No products in this category yet.'}
            {search ? (
              <Button
                type="button"
                variant="outline"
                className="ml-3"
                onClick={() => {
                  setSearchInput('');
                  setSearch('');
                  setPage(0);
                }}
              >
                Clear search
              </Button>
            ) : null}
            {page > 0 ? (
              <Button type="button" variant="outline" className="ml-3" onClick={() => setPage(0)}>
                Back to first page
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-[24px] border border-dashed border-black/20 bg-[#f8fbff] px-5 py-4 text-sm text-black/70">
              Your catalog is connected, but no published products are available for this view yet.
            </div>
            <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
              {previewCards.map((card) => (
                <article
                  key={card.name}
                  className="overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-[0_4px_4px_rgba(0,0,0,0.12)]"
                >
                  <div className="relative h-[260px] w-full bg-[linear-gradient(180deg,#f8fbff_0%,#eef3fb_100%)]">
                    <ProductImagePlaceholder />
                    <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#004385]">
                      Preview
                    </span>
                  </div>
                  <div className="space-y-2 p-5">
                    <p className="text-base font-bold">{card.name}</p>
                    <p className="text-sm text-black/70">{card.subtitle}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
