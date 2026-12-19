'use client';

import { AdminShell, formatAdminDate } from '@/components/admin-shell';
import { CatalogAccessNotice } from '@/components/catalog-access-notice';
import { CatalogTabs } from '@/components/catalog-tabs';
import { useCatalogAccess } from '@/lib/use-catalog-access';
import {
  createAdminCategory,
  deleteAdminCategory,
  getAdminCategoriesPage,
  updateAdminCategory,
  type AdminCategory,
} from '@/lib/products';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Skeleton,
  Textarea,
  Pagination,
} from '@tamiym/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useClampPage, useLocalPage } from '@/lib/use-page';

type CategoryFormState = {
  name: string;
  slug: string;
  description: string;
};

const emptyForm: CategoryFormState = {
  name: '',
  slug: '',
  description: '',
};

function toFormState(category: AdminCategory): CategoryFormState {
  return {
    name: category.name,
    slug: category.slug,
    description: category.description ?? '',
  };
}

export default function AdminCatalogCategoriesPage() {
  const queryClient = useQueryClient();
  const access = useCatalogAccess();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [form, setForm] = useState<CategoryFormState>(emptyForm);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { page, setPage } = useLocalPage();
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', 'page', page],
    queryFn: () => getAdminCategoriesPage({ page }),
    placeholderData: keepPreviousData,
  });
  useClampPage(page, setPage, categoriesQuery.data?.totalPages, categoriesQuery.isPlaceholderData);
  const categories = categoriesQuery.data?.items ?? [];
  // Kept as an object, not looked up in the list: the row may be on another page.
  const [selectedCategory, setSelectedCategory] = useState<AdminCategory | null>(null);

  const upsertMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        description: form.description.trim() || undefined,
      };

      if (selectedCategoryId) {
        return updateAdminCategory(selectedCategoryId, payload);
      }

      return createAdminCategory(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      setMessage(selectedCategoryId ? 'Category updated.' : 'Category created.');
      setError(null);
      if (!selectedCategoryId) {
        setForm(emptyForm);
      }
    },
    onError: (mutationError: { message?: string }) => {
      setError(mutationError.message || 'We could not save the category.');
      setMessage(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminCategory(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      setMessage('Category deleted.');
      setError(null);
      setSelectedCategoryId(null);
      setSelectedCategory(null);
      setForm(emptyForm);
    },
    onError: (mutationError: { message?: string }) => {
      setError(mutationError.message || 'We could not delete the category.');
      setMessage(null);
    },
  });

  function beginCreate() {
    setSelectedCategoryId(null);
    setSelectedCategory(null);
    setForm(emptyForm);
    setMessage(null);
    setError(null);
  }

  function beginEdit(category: AdminCategory) {
    setSelectedCategoryId(category.id);
    setSelectedCategory(category);
    setForm(toFormState(category));
    setMessage(null);
    setError(null);
  }

  return (
    <AdminShell
      activeNav="catalog"
      title="Categories"
      description="Manage the catalog groupings that products roll up under in admin and storefront filtering."
    >
      <CatalogTabs active="categories" />
      <CatalogAccessNotice
        state={access.state}
        canChange={access.canManageCatalog}
        subject="categories"
        onRetry={access.retry}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader>
            <CardTitle>Category list</CardTitle>
            <CardDescription>
              Categories are used for product organization and storefront browsing.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {categoriesQuery.isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-2xl" />
                ))}
              </div>
            ) : categoriesQuery.isError ? (
              <p className="text-sm text-red-700">We could not load categories right now.</p>
            ) : categories.length > 0 ? (
              <>
                {categories.map((category) => {
                  const active = category.id === selectedCategoryId;

                  return (
                    <div
                      key={category.id}
                      className={`rounded-2xl border px-5 py-4 transition ${
                        active
                          ? 'border-primary bg-primary-50/40'
                          : 'border-black/8 bg-white hover:border-primary/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-tamiym-blue">{category.name}</p>
                          <p className="text-xs text-black/55">{category.slug}</p>
                          <p className="text-xs text-black/45">
                            Updated {formatAdminDate(category.updatedAt)}
                          </p>
                        </div>
                        {access.canManageCatalog ? (
                          <Button variant="secondary" size="sm" onClick={() => beginEdit(category)}>
                            Edit
                          </Button>
                        ) : null}
                      </div>
                      <p className="mt-3 text-sm leading-6 text-black/65">
                        {category.description || 'No description yet.'}
                      </p>
                    </div>
                  );
                })}
                {categoriesQuery.data ? (
                  <div className="overflow-hidden rounded-2xl border border-black/8">
                    <Pagination
                      label="Categories"
                      page={categoriesQuery.data.page}
                      totalPages={categoriesQuery.data.totalPages}
                      total={categoriesQuery.data.total}
                      limit={categoriesQuery.data.limit}
                      noun="category"
                      nounPlural="categories"
                      busy={categoriesQuery.isFetching}
                      onPageChange={setPage}
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <EmptyState
                title="No categories yet"
                description="Create the first category so products can be grouped properly."
              />
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {access.canManageCatalog ? (
            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>{selectedCategory ? 'Edit category' : 'Create category'}</CardTitle>
                <CardDescription>
                  Slugs are optional. If you leave one blank, the backend will generate it from the
                  name.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, name: event.target.value }))
                    }
                    placeholder="e.g. T-Shirts"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="slug">Slug</Label>
                  <Input
                    id="slug"
                    value={form.slug}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, slug: event.target.value }))
                    }
                    placeholder="e.g. t-shirts"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={form.description}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, description: event.target.value }))
                    }
                    placeholder="Short storefront-facing description"
                  />
                </div>

                <div className="flex flex-col gap-3">
                  <Button
                    className="w-full"
                    onClick={() => {
                      setMessage(null);
                      setError(null);
                      upsertMutation.mutate();
                    }}
                    disabled={upsertMutation.isPending || !form.name.trim()}
                  >
                    {upsertMutation.isPending
                      ? 'Saving...'
                      : selectedCategory
                        ? 'Save category'
                        : 'Create category'}
                  </Button>
                  <Button variant="ghost" className="w-full" onClick={beginCreate}>
                    Clear form
                  </Button>
                  {selectedCategory ? (
                    <Button
                      variant="destructive"
                      className="w-full"
                      onClick={() => {
                        setMessage(null);
                        setError(null);
                        deleteMutation.mutate(selectedCategory.id);
                      }}
                      disabled={deleteMutation.isPending}
                    >
                      {deleteMutation.isPending ? 'Deleting...' : 'Delete category'}
                    </Button>
                  ) : null}
                </div>

                {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
                {error ? <p className="text-sm text-red-700">{error}</p> : null}
              </CardContent>
            </Card>
          ) : null}

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Operational note</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm leading-6 text-black/65">
              <p>Deletion is blocked by the API when products still reference a category.</p>
              <p>
                Edit the category first, or reassign linked products in the products workspace
                before deleting it.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
