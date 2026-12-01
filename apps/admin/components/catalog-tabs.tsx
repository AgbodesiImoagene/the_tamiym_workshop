import { cn } from '@tamiym/ui';
import Link from 'next/link';

const TABS = [
  { key: 'products', label: 'Products', href: '/admin/catalog/products' },
  { key: 'categories', label: 'Categories', href: '/admin/catalog/categories' },
] as const;

/** Switches between the two catalogue pages, so Categories can be found from Products. */
export function CatalogTabs({ active }: { active: (typeof TABS)[number]['key'] }) {
  return (
    <nav aria-label="Catalog" className="mb-6 flex gap-2 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? 'page' : undefined}
          className={cn(
            '-mb-px border-b-2 px-4 py-2 text-sm font-semibold',
            tab.key === active
              ? 'border-primary text-primary-700'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
