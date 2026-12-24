'use client';

import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { fundraisingEnabled } from '@/lib/features';
import { authApi, type ApiError, type User } from '@/lib/auth';
import { UserRole } from '@tamiym/types';
import {
  Avatar,
  AvatarFallback,
  Button,
  Card,
  CardContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
  cn,
} from '@tamiym/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

export type AdminNavKey =
  | 'overview'
  | 'orders'
  | 'refunds'
  | 'campaigns'
  | 'payouts'
  | 'catalog'
  | 'pricing'
  | 'shipping'
  | 'moderation'
  | 'notifications'
  | 'users'
  | 'team'
  | 'roles'
  | 'activity-log'
  | 'settings'
  | 'account';

interface AdminShellProps {
  activeNav: AdminNavKey;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

interface AdminNavItem {
  key: AdminNavKey;
  label: string;
  href: string;
  hint: string;
  /** Admin permission that shows this entry (TTW-321); a list shows it for any one of them (TTW-326). No code: every admin sees it. */
  permission?: string | readonly string[];
}

const primaryNavItems: AdminNavItem[] = [
  { key: 'overview', label: 'Overview', href: '/admin', hint: 'Triage' },
  {
    key: 'orders',
    label: 'Orders',
    href: '/admin/orders',
    hint: 'Refunds and status',
    permission: 'orders.view',
  },
  {
    key: 'refunds',
    label: 'Refunds',
    href: '/admin/refunds',
    hint: 'Follow customer refunds',
    permission: 'orders.view',
  },
  { key: 'campaigns', label: 'Campaigns', href: '/admin/campaigns', hint: 'Review queue' },
  {
    key: 'payouts',
    label: 'Payouts',
    href: '/admin/payouts/runs',
    hint: 'Runs and adjustments',
    permission: 'payouts.view',
  },
];

/** Always visible to every admin: their own account, never gated by a permission. */
const accountNavItems: AdminNavItem[] = [
  {
    key: 'account',
    label: 'My account',
    href: '/admin/account',
    hint: 'Name, email, password',
  },
];

const secondaryNavItems: AdminNavItem[] = [
  {
    key: 'catalog',
    label: 'Catalog',
    href: '/admin/catalog/products',
    hint: 'Products and categories',
  },
  {
    key: 'pricing',
    label: 'Pricing',
    href: '/admin/pricing/discounts',
    hint: 'Discounts and bulk rules',
  },
  { key: 'shipping', label: 'Shipping', href: '/admin/shipping/zones', hint: 'Zones and rates' },
  {
    key: 'moderation',
    label: 'Moderation',
    href: fundraisingEnabled ? '/admin/moderation/campaigns' : '/admin/moderation/designs',
    hint: fundraisingEnabled ? 'Campaigns, designs, media' : 'Designs, media',
    // TTW-360: without the campaign queue, the page behind this entry needs the moderation right.
    permission: fundraisingEnabled ? undefined : 'moderation.manage',
  },
  {
    key: 'notifications',
    label: 'Notifications',
    href: '/admin/notifications',
    hint: 'Operational alerts',
    permission: ['notifications.manage', 'notifications.broadcast'],
  },
  {
    key: 'users',
    label: 'Users',
    href: '/admin/users',
    hint: 'Customers & organisers',
    permission: 'users.view',
  },
  {
    key: 'team',
    label: 'Admin team',
    href: '/admin/team',
    hint: 'Staff & access',
    permission: ['admins.view', 'admins.invite', 'roles.manage'],
  },
  {
    key: 'roles',
    label: 'Roles',
    href: '/admin/team/roles',
    hint: 'Permissions',
    permission: ['admins.view', 'admins.invite', 'roles.manage'],
  },
  {
    key: 'activity-log',
    label: 'Activity journal',
    href: '/admin/activity-log',
    hint: 'Who changed what',
    permission: 'audit.view',
  },
  {
    key: 'settings',
    label: 'Settings',
    href: '/admin/settings/site',
    hint: 'Site policies',
    permission: 'settings.manage',
  },
];

const SIDEBAR_COLLAPSED_KEY = 'tamiym.admin.sidebar.collapsed';
const collapsedListeners = new Set<() => void>();

function subscribeCollapsed(listener: () => void) {
  collapsedListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    collapsedListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** On the dark sidebar the theme ring colour is too faint: keyboard focus gets a white outline. */
const SIDEBAR_FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function formatName(user: User | null) {
  if (!user) return 'Admin user';
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return fullName || user.email;
}

function getInitials(user: User | null): string {
  if (!user) return 'AU';
  const first = user.firstName?.trim()[0]?.toUpperCase() ?? '';
  const last = user.lastName?.trim()[0]?.toUpperCase() ?? '';
  return first + last || (user.email[0]?.toUpperCase() ?? 'AU');
}

export function formatAdminCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatAdminDate(value?: string | null) {
  if (!value) return 'Not recorded';
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

/**
 * Every page mounts the shell again, so the sidebar starts at its top. In a short window, bring the
 * current page's entry into view. Only the sidebar moves: `scrollIntoView` would also move the page
 * on small screens, where the sidebar does not scroll.
 */
function revealCurrentEntry(sidebar: HTMLElement) {
  const current = sidebar.querySelector('[aria-current="page"]');
  if (!current || sidebar.scrollHeight <= sidebar.clientHeight) return;

  const hidden = current.getBoundingClientRect().bottom - sidebar.getBoundingClientRect().bottom;
  if (hidden > 0) {
    sidebar.scrollTop += hidden + parseFloat(getComputedStyle(sidebar).paddingBottom);
  }
}

function SidebarSection({
  label,
  items,
  activeNav,
  compact = false,
}: {
  label: string;
  items: AdminNavItem[];
  activeNav: AdminNavKey;
  /** Slim sidebar: one letter per entry, the name in a tooltip and for screen readers. */
  compact?: boolean;
}) {
  return (
    <div className="space-y-2">
      {compact ? (
        <div className="mx-auto h-px w-6 bg-white/15" aria-hidden="true" />
      ) : (
        <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.28em] text-white/70">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {items.map((item) => {
          const active = item.key === activeNav;

          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              title={compact ? item.label : undefined}
              className={cn(
                'block rounded-2xl border py-3 transition',
                compact ? 'px-0' : 'px-4',
                SIDEBAR_FOCUS,
                active
                  ? 'border-accent bg-accent text-accent-foreground shadow-sm'
                  : 'border-white/10 bg-white/5 text-white/90 hover:border-white/30 hover:bg-white/10 hover:text-white'
              )}
            >
              {compact ? (
                <div className="text-center text-sm font-semibold">
                  <span aria-hidden="true">{item.label.charAt(0)}</span>
                  <span className="sr-only">{item.label}</span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{item.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em]',
                      active ? 'bg-accent-foreground text-white' : 'bg-white/10 text-white/80'
                    )}
                  >
                    {item.hint}
                  </span>
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function AdminShell({ activeNav, title, description, actions, children }: AdminShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  // Server and first client render are expanded; the saved choice applies right after hydration.
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  // The mobile drawer is always full width: only the desktop sidebar gets slim.
  const compact = collapsed && !menuOpen;

  function toggleCollapsed() {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '0' : '1');
    } catch {
      // Not saved: the sidebar keeps its current state.
    }
    collapsedListeners.forEach((listener) => listener());
  }
  const permissions = useMyAdminPermissions();
  // Nothing with a permission code shows while the permissions load or when they failed to load.
  const visible = (items: AdminNavItem[]) =>
    items.filter(
      (item) =>
        !item.permission ||
        (!permissions.isLoading &&
          !permissions.isError &&
          [item.permission].flat().some((code) => permissions.can(code)))
    );
  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const breadcrumb = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    return parts.length ? parts.join(' / ') : 'admin';
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;

    async function loadUser() {
      try {
        const currentUser = await authApi.getMe();
        if (cancelled) return;

        if (currentUser.role !== UserRole.ADMIN) {
          await authApi.logout();
          router.replace('/auth/login');
          return;
        }

        setUser(currentUser);
      } catch (error) {
        const apiError = error as ApiError;
        if (apiError.statusCode === 401) {
          router.replace('/auth/login');
          return;
        }
        setAuthError(apiError.message || 'Unable to verify admin session.');
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadUser();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // The entries that need a permission appear once it is known, and push the current entry down:
  // reveal it again then.
  useEffect(() => {
    if (sidebarRef.current) revealCurrentEntry(sidebarRef.current);
  }, [isLoading, activeNav, menuOpen, permissions.isLoading, permissions.isError]);

  // Below `lg` the menu is a drawer: Escape closes it and hands the focus back to its button.
  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  async function handleLogout() {
    try {
      await authApi.logout();
      router.push('/auth/login');
    } catch {
      setAuthError('We could not sign you out right now.');
    }
  }

  if (isLoading) {
    return (
      <div className="grid min-h-screen lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="bg-gray-950 px-5 py-6">
          <Skeleton className="mb-6 h-28 w-full rounded-2xl bg-white/10" />
          <div className="space-y-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-2xl bg-white/10" />
            ))}
          </div>
        </aside>
        <div className="px-8 py-8">
          <Skeleton className="mb-4 h-9 w-64 rounded-xl" />
          <Skeleton className="mb-8 h-5 w-96 rounded-xl" />
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <Card className="w-full max-w-lg rounded-[1.75rem] border-white/10 bg-white">
          <CardContent className="space-y-4 p-8">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">
                Admin access
              </p>
              <h1 className="text-2xl font-semibold text-tamiym-blue">Session check failed</h1>
            </div>
            <p className="text-sm text-black/70">{authError}</p>
            <div className="flex gap-3">
              <Link
                href="/auth/login"
                className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-5 text-sm font-medium text-accent-foreground"
              >
                Go to sign in
              </Link>
              <Button variant="secondary" onClick={() => router.refresh()}>
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f3f6fb] text-black">
      <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-gray-950 px-4 py-3 text-white lg:hidden">
        <Link href="/admin" className={cn('rounded-lg text-sm font-semibold', SIDEBAR_FOCUS)}>
          Tamiym Admin
        </Link>
        <button
          ref={menuButtonRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="admin-sidebar"
          onClick={() => setMenuOpen((open) => !open)}
          className={cn(
            'rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold',
            SIDEBAR_FOCUS
          )}
        >
          Menu
        </button>
      </div>
      {menuOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => {
            setMenuOpen(false);
            menuButtonRef.current?.focus();
          }}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      ) : null}
      <div
        className={cn(
          'grid min-h-screen transition-[grid-template-columns]',
          compact ? 'lg:grid-cols-[88px_minmax(0,1fr)]' : 'lg:grid-cols-[280px_minmax(0,1fr)]'
        )}
      >
        <aside
          id="admin-sidebar"
          ref={sidebarRef}
          data-collapsed={compact ? 'true' : 'false'}
          // A link to the page we are already on does not remount the shell: close the drawer.
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('a')) setMenuOpen(false);
          }}
          className={cn(
            'no-scrollbar border-r border-white/10 bg-gray-950 py-6 text-white',
            compact ? 'px-3' : 'px-5',
            menuOpen
              ? 'fixed inset-y-0 left-0 z-40 block w-80 max-w-[85vw] overflow-y-auto overscroll-contain'
              : 'hidden',
            'lg:sticky lg:inset-y-auto lg:top-0 lg:z-auto lg:flex lg:flex-col lg:h-dvh lg:w-auto lg:max-w-none lg:overflow-y-auto lg:overscroll-contain'
          )}
        >
          <div className="space-y-6 pb-6">
            {compact ? (
              <Link
                href="/admin"
                aria-label="Tamiym Admin"
                title="Tamiym Admin"
                className={cn(
                  'block rounded-2xl border border-white/10 bg-white/5 py-3 text-center text-sm font-bold text-accent',
                  SIDEBAR_FOCUS
                )}
              >
                T
              </Link>
            ) : (
              <Link
                href="/admin"
                className={cn(
                  'block rounded-2xl border border-white/10 bg-white/5 p-4',
                  SIDEBAR_FOCUS
                )}
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-accent">
                  Tamiym Admin
                </p>
                <p className="mt-3 text-xl font-semibold">Operations Console</p>
                <p className="mt-2 text-sm text-white/65">
                  {fundraisingEnabled
                    ? 'Queue-driven admin surface for orders, campaigns, and payouts.'
                    : 'Queue-driven admin surface for orders and the catalogue.'}
                </p>
              </Link>
            )}

            <SidebarSection
              label="Core work"
              items={visible(
                primaryNavItems.filter(
                  (item) => fundraisingEnabled || !['campaigns', 'payouts'].includes(item.key)
                )
              )}
              activeNav={activeNav}
              compact={compact}
            />
            <SidebarSection
              label="Later domains"
              items={visible(secondaryNavItems)}
              activeNav={activeNav}
              compact={compact}
            />
            <SidebarSection
              label="Your account"
              items={accountNavItems}
              activeNav={activeNav}
              compact={compact}
            />
          </div>

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'group mt-auto hidden h-9 w-full items-center gap-2 border-t border-white/10 pt-3 text-xs font-medium uppercase tracking-[0.2em] text-white/50 transition hover:text-white lg:flex',
              SIDEBAR_FOCUS,
              compact ? 'justify-center' : 'justify-start px-1'
            )}
          >
            <svg
              viewBox="0 0 24 24"
              className={cn(
                'h-4 w-4 shrink-0 transition-transform group-hover:-translate-x-0.5',
                compact && 'rotate-180 group-hover:translate-x-0.5'
              )}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m11 17-5-5 5-5" />
              <path d="m18 17-5-5 5-5" />
            </svg>
            {!compact && <span aria-hidden="true">Collapse</span>}
          </button>
        </aside>

        <div className="min-w-0">
          <header className="border-b border-black/8 bg-white/90 px-6 py-5 backdrop-blur lg:px-8">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-black/45">
                  {breadcrumb}
                </p>
                <div className="space-y-1">
                  <h1 className="text-3xl font-semibold tracking-[-0.03em] text-tamiym-blue">
                    {title}
                  </h1>
                  {description ? (
                    <p className="max-w-3xl text-sm leading-6 text-black/65">{description}</p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                {actions}
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Account menu"
                      className="flex items-center gap-3 rounded-2xl border border-black/8 bg-[#f7f9fc] px-4 py-3 text-left transition hover:border-black/20 hover:bg-white"
                    >
                      <Avatar className="h-8 w-8">
                        <AvatarFallback className="bg-tamiym-blue text-xs font-semibold text-white">
                          {getInitials(user)}
                        </AvatarFallback>
                      </Avatar>
                      <span>
                        <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                          Signed in as
                        </span>
                        <span className="mt-0.5 block text-sm font-semibold text-tamiym-blue">
                          {formatName(user)}
                        </span>
                      </span>
                      <span className="ml-2 rounded-full bg-tamiym-blue px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white">
                        {user?.role}
                      </span>
                      <span aria-hidden="true" className="text-sm text-black/55">
                        ▾
                      </span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {user?.email ? (
                      <>
                        <div className="px-2 py-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-black/45">
                            Signed in with
                          </p>
                          <p className="mt-0.5 break-all text-sm font-medium">{user.email}</p>
                        </div>
                        <DropdownMenuSeparator />
                      </>
                    ) : null}
                    <DropdownMenuItem onSelect={() => router.push('/admin/account')}>
                      My account
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void handleLogout()}>
                      Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </header>

          <main className="px-6 py-8 lg:px-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
