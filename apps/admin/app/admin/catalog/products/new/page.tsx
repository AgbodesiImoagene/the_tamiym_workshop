'use client';

import { AdminShell } from '@/components/admin-shell';
import { CatalogAccessNotice } from '@/components/catalog-access-notice';
import { parseSizeCm } from '@/lib/product-real-size';
import { createAdminProduct, getAdminCategoryOptions } from '@/lib/products';
import { useCatalogAccess } from '@/lib/use-catalog-access';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

export default function AdminNewProductPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const access = useCatalogAccess();
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: getAdminCategoryOptions,
  });

  const defaultCategoryId = useMemo(
    () => categoriesQuery.data?.[0]?.id ?? '',
    [categoriesQuery.data]
  );

  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'ARCHIVED'>('DRAFT');
  const [error, setError] = useState<string | null>(null);

  const effectiveCategoryId = categoryId || defaultCategoryId;

  const createMutation = useMutation({
    mutationFn: () => {
      const height = parseSizeCm(heightCm);
      const width = parseSizeCm(widthCm);
      if (!height.ok || !width.ok) {
        throw new Error('Height and width must be a number of cm of at least 0.1, or left empty.');
      }
      return createAdminProduct({
        categoryId: effectiveCategoryId,
        name: name.trim(),
        slug: slug.trim() || undefined,
        description: description.trim() || undefined,
        status,
        heightMm: height.mm,
        widthMm: width.mm,
      });
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-products-full'] });
      router.push(`/admin/catalog/products/${data.id}`);
    },
    onError: (e: Error & { message?: string }) => {
      setError(e.message || 'Could not create product.');
    },
  });

  return (
    <AdminShell
      activeNav="catalog"
      title="New product"
      description="Create a draft product, then open workshop setup to add views and template layers."
      actions={
        <Link href="/admin/catalog/products">
          <Button variant="ghost" size="sm">
            ← Products
          </Button>
        </Link>
      }
    >
      {access.state === 'loading' ? (
        <p className="text-sm text-muted-foreground">Checking your permissions…</p>
      ) : access.state === 'error' ? (
        <CatalogAccessNotice
          state={access.state}
          canChange={false}
          subject="products"
          onRetry={access.retry}
        />
      ) : !access.canManageCatalog ? (
        <Card
          className="max-w-xl rounded-[1.75rem] border-border shadow-xs"
          data-testid="catalog-no-access"
        >
          <CardContent className="space-y-2 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">You don&apos;t have access</h2>
            <p className="text-sm text-muted-foreground">
              Creating a product needs the catalog permission (catalog.manage). Ask an admin who can
              edit roles.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="max-w-xl rounded-[1.75rem] border-border shadow-xs">
          <CardHeader>
            <CardTitle>Basics</CardTitle>
            <CardDescription>
              Slug is optional; one is generated from the name if omitted.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {categoriesQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading categories…</p>
            ) : !categoriesQuery.data?.length ? (
              <p className="text-sm text-red-600">
                Add a category first in{' '}
                <Link href="/admin/catalog/categories" className="underline">
                  Catalog → Categories
                </Link>
                .
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="np-cat">Category</Label>
                  <Select value={effectiveCategoryId} onValueChange={setCategoryId}>
                    <SelectTrigger id="np-cat" className="h-11 w-full rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categoriesQuery.data.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="np-name">Name</Label>
                  <Input
                    id="np-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Classic crewneck"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="np-slug">Slug (optional)</Label>
                  <Input
                    id="np-slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="classic-crewneck"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="np-desc">Description</Label>
                  <Textarea
                    id="np-desc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="np-height">Height (cm, optional)</Label>
                    <Input
                      id="np-height"
                      inputMode="decimal"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      placeholder="e.g. 70"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="np-width">Width (cm, optional)</Label>
                    <Input
                      id="np-width"
                      inputMode="decimal"
                      value={widthCm}
                      onChange={(e) => setWidthCm(e.target.value)}
                      placeholder="e.g. 50"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    Real-life size of the item, for admin reference only. It changes no price or
                    shipping rate.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="np-status">Status</Label>
                  <Select value={status} onValueChange={(val) => setStatus(val as typeof status)}>
                    <SelectTrigger id="np-status" className="h-11 w-full rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DRAFT">Draft</SelectItem>
                      <SelectItem value="ARCHIVED">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    To put it on sale, add a price on the product page, then set it to Active.
                  </p>
                </div>
                {error ? <p className="text-sm text-red-600">{error}</p> : null}
                <Button
                  type="button"
                  disabled={createMutation.isPending || !name.trim() || !effectiveCategoryId}
                  onClick={() => createMutation.mutate()}
                >
                  {createMutation.isPending ? 'Creating…' : 'Create product'}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
