'use client';

/* eslint-disable react-hooks/set-state-in-effect -- Product changes intentionally reset the local settings editor. */

import { mmToCm, parseSizeCm } from '@/lib/product-real-size';
import {
  deleteAdminProduct,
  getAdminCategoryOptions,
  updateAdminProduct,
  type AdminProductDetail,
} from '@/lib/products';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type ProductForm = {
  name: string;
  slug: string;
  description: string;
  status: string;
  categoryId: string;
  heightCm: string;
  widthCm: string;
  isBestSeller: boolean;
  expressProduction: boolean;
};

const BADGE_SWITCHES = [
  {
    field: 'isBestSeller',
    id: 'prod-best-seller',
    label: 'Best Seller',
    help: 'Shows a badge on the product photo in the customer catalogue.',
  },
  {
    field: 'expressProduction',
    id: 'prod-express',
    label: '2-Day Express Production Available',
    help: 'Shows a tag on the product card. It does not change delivery times or checkout.',
  },
] as const;

function formFromProduct(product: AdminProductDetail): ProductForm {
  return {
    name: product.name,
    slug: product.slug,
    description: product.description ?? '',
    status: product.status,
    categoryId: product.category?.id ?? '',
    heightCm: mmToCm(product.heightMm),
    widthCm: mmToCm(product.widthMm),
    isBestSeller: product.isBestSeller,
    expressProduction: product.expressProduction,
  };
}

export function ProductSettingsPanel({
  product,
  canEdit,
  onUpdated,
}: {
  product: AdminProductDetail;
  /** `catalog.manage` (TTW-323): without it the fields are shown but disabled and Save and Delete are hidden. */
  canEdit: boolean;
  onUpdated: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: getAdminCategoryOptions,
  });

  const [form, setForm] = useState<ProductForm>(() => formFromProduct(product));

  useEffect(() => {
    setForm(formFromProduct(product));
  }, [product]);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const saveMutation = useMutation({
    mutationFn: () => {
      const height = parseSizeCm(form.heightCm);
      const width = parseSizeCm(form.widthCm);
      if (!height.ok || !width.ok) {
        throw new Error('Height and width must be a number of cm of at least 0.1, or left empty.');
      }
      return updateAdminProduct(product.id, {
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        description: form.description.trim() || undefined,
        status: form.status as AdminProductDetail['status'],
        categoryId: form.categoryId || undefined,
        isBestSeller: form.isBestSeller,
        heightMm: height.mm ?? null,
        widthMm: width.mm ?? null,
        expressProduction: form.expressProduction,
      });
    },
    onSuccess: async () => {
      setMessage('Product saved.');
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-products-full'] });
      onUpdated();
    },
    onError: (e: Error & { message?: string }) => {
      setError(e.message || 'Save failed.');
      setMessage(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAdminProduct(product.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-products-full'] });
      router.push('/admin/catalog/products');
    },
    onError: (e: Error & { message?: string }) => {
      setError(e.message || 'Delete failed.');
      setMessage(null);
    },
  });

  function confirmDelete() {
    setConfirmDeleteOpen(true);
  }

  return (
    <>
      <Card className="rounded-[1.75rem] border-border shadow-xs">
        <CardHeader>
          <CardTitle>Product details</CardTitle>
          <CardDescription>Name, slug, category, and lifecycle status.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset disabled={!canEdit} className="min-w-0 space-y-4 border-0 p-0">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prod-name">Name</Label>
                <Input
                  id="prod-name"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prod-slug">Slug</Label>
                <Input
                  id="prod-slug"
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prod-desc">Description</Label>
              <Textarea
                id="prod-desc"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            {categoriesQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading categories…</p>
            ) : !categoriesQuery.data?.length ? (
              <p className="text-sm text-red-600">
                Add a category in{' '}
                <Link href="/admin/catalog/categories" className="underline">
                  Catalog → Categories
                </Link>{' '}
                before editing this product.
              </p>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prod-height">Height (cm, optional)</Label>
                <Input
                  id="prod-height"
                  inputMode="decimal"
                  placeholder="e.g. 70"
                  value={form.heightCm}
                  onChange={(e) => setForm((f) => ({ ...f, heightCm: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prod-width">Width (cm, optional)</Label>
                <Input
                  id="prod-width"
                  inputMode="decimal"
                  placeholder="e.g. 50"
                  value={form.widthCm}
                  onChange={(e) => setForm((f) => ({ ...f, widthCm: e.target.value }))}
                />
              </div>
              <p className="text-xs text-muted-foreground md:col-span-2">
                Real-life size of the item, for admin reference only. It changes no price or
                shipping rate.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="prod-status">Status</Label>
                <Select
                  value={form.status}
                  onValueChange={(val) => setForm((f) => ({ ...f, status: val }))}
                >
                  <SelectTrigger id="prod-status" className="h-11 w-full rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="ARCHIVED">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="prod-cat">Category</Label>
                <Select
                  value={form.categoryId}
                  onValueChange={(val) => setForm((f) => ({ ...f, categoryId: val }))}
                  disabled={!categoriesQuery.data?.length}
                >
                  <SelectTrigger id="prod-cat" className="h-11 w-full rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(categoriesQuery.data ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <fieldset className="space-y-3">
              <legend className="mb-3 text-sm font-medium">Catalogue badges</legend>
              {BADGE_SWITCHES.map(({ field, id, label, help }) => (
                <div key={field} className="flex items-start gap-3">
                  <Switch
                    id={id}
                    aria-describedby={`${id}-help`}
                    className="mt-0.5"
                    checked={form[field]}
                    onCheckedChange={(checked) => setForm((f) => ({ ...f, [field]: checked }))}
                  />
                  <div className="space-y-1">
                    <Label htmlFor={id}>{label}</Label>
                    <p id={`${id}-help`} className="text-sm text-muted-foreground">
                      {help}
                    </p>
                  </div>
                </div>
              ))}
            </fieldset>
          </fieldset>
          {message ? <p className="text-sm text-green-700">{message}</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex flex-wrap gap-3">
            {canEdit ? (
              <Button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={
                  saveMutation.isPending ||
                  !form.name.trim() ||
                  !form.categoryId ||
                  !categoriesQuery.data?.length
                }
              >
                {saveMutation.isPending ? 'Saving…' : 'Save product'}
              </Button>
            ) : null}
            {canEdit ? (
              <Button
                type="button"
                variant="destructive"
                onClick={confirmDelete}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Deleting…' : 'Delete product'}
              </Button>
            ) : null}
            <Link href="/admin/catalog/categories">
              <Button type="button" variant="ghost" size="sm">
                Manage categories
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={`Delete product?`}
        description={`Delete "${product.name}"? This only succeeds if the product has no orders or designs.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => deleteMutation.mutate()}
      />
    </>
  );
}
