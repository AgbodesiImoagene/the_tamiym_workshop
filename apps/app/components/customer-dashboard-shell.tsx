'use client';

import { fundraisingEnabled } from '@/lib/features';
import { EmailVerificationBanner } from '@/components/email-verification-banner';
import { authApi } from '@/lib/auth';
import { customerAssets } from '@/lib/assets';
import type { NavKey } from '@/lib/dashboard-nav';
import { mayLeave } from '@/lib/leave-guard';
import { UserAvatar } from '@/components/user-avatar';
import { Button, Skeleton, Tooltip, TooltipContent, TooltipTrigger, cn } from '@tamiym/ui';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSyncExternalStore, type ReactNode } from 'react';

interface CustomerDashboardShellProps {
  activeNav: NavKey;
  /** Undefined while the account is loading: the sidebar then shows a placeholder, never a made-up name. */
  displayName?: string;
  /** Version of the user's profile picture (TTW-263). Absent: the initials are shown. */
  avatarVersion?: string;
  children: ReactNode;
}

const desktopNavItems: Array<{
  key: NavKey;
  label: string;
  href?: string;
  icon: () => ReactNode;
}> = [
  { key: 'home', label: 'Home', href: '/dashboard', icon: HomeIcon },
  { key: 'products', label: 'Products', href: '/dashboard/products', icon: GridIcon },
  { key: 'cart', label: 'Cart', href: '/dashboard/cart', icon: CartIcon },
  { key: 'design', label: 'Design', href: '/dashboard/design', icon: PenIcon },
  { key: 'orders', label: 'Orders', href: '/dashboard/orders', icon: TruckIcon },
  { key: 'fundraiser', label: 'Fundraiser', href: '/dashboard/fundraiser', icon: CreditCardIcon },
];

const SIDEBAR_COLLAPSED_KEY = 'tamiym.sidebar.collapsed';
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

export function CustomerDashboardShell({
  activeNav,
  displayName,
  avatarVersion,
  children,
}: CustomerDashboardShellProps) {
  const router = useRouter();
  // Server and first client render are expanded; the saved choice applies right after hydration.
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);

  function toggleCollapsed() {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '0' : '1');
    } catch {
      // Not saved: the sidebar keeps its current state.
    }
    collapsedListeners.forEach((listener) => listener());
  }

  async function handleLogout() {
    // TTW-291: the open page may hold work that signing out would lose.
    if (!mayLeave()) return;
    try {
      await authApi.logout();
      router.push('/auth/login');
    } catch (error) {
      console.error('Logout failed:', error);
    }
  }

  return (
    <main className="min-h-screen bg-white text-black">
      <div className="lg:flex">
        <aside
          className={cn(
            'sticky top-0 hidden h-screen shrink-0 flex-col justify-between self-start overflow-y-auto bg-black py-12 text-white transition-[width] lg:flex',
            collapsed ? 'w-[80px] px-[10px]' : 'w-[300px] px-[15px]'
          )}
        >
          <div className="space-y-10">
            {displayName ? (
              <div className={cn('flex items-center gap-3 px-1', collapsed && 'justify-center')}>
                <UserAvatar
                  initials={displayName.slice(0, 2).toUpperCase()}
                  avatarVersion={avatarVersion}
                  alt={`${displayName}'s profile picture`}
                  className="h-10 w-10"
                  initialsClassName="text-sm text-white"
                />
                {!collapsed && <p className="text-base font-medium">{displayName}</p>}
              </div>
            ) : (
              <div
                className="flex items-center gap-3 px-1"
                data-testid="sidebar-user-loading"
                aria-hidden="true"
              >
                <Skeleton className="h-10 w-10 shrink-0 rounded-full bg-white/20" />
                {!collapsed && <Skeleton className="h-5 w-28 bg-white/20" />}
              </div>
            )}

            <nav className="space-y-4">
              {desktopNavItems
                .filter((item) => item.key !== 'fundraiser' || fundraisingEnabled)
                .map(({ key, label, href, icon: Icon }) => {
                  const isActive = key === activeNav;
                  const content = (
                    <span
                      className={cn(
                        'flex h-10 w-full items-center gap-2 rounded-b-[10px] border-b text-left text-base font-medium transition',
                        collapsed ? 'justify-center px-0' : 'px-4',
                        isActive
                          ? 'border-white bg-white text-[#004385]'
                          : 'border-white text-white hover:bg-white/10'
                      )}
                    >
                      <Icon />
                      <span className={cn(collapsed && 'sr-only')}>{label}</span>
                    </span>
                  );

                  const item = href ? (
                    <Link href={href}>{content}</Link>
                  ) : (
                    <button type="button" className="w-full text-left">
                      {content}
                    </button>
                  );

                  return collapsed ? (
                    <Tooltip key={key}>
                      <TooltipTrigger asChild>{item}</TooltipTrigger>
                      <TooltipContent side="right">{label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    <div key={key}>{item}</div>
                  );
                })}
            </nav>
          </div>

          <div className="space-y-6">
            {!collapsed && (
              <div
                className="mx-auto h-[280px] w-full max-w-[240px] bg-contain bg-center bg-no-repeat"
                style={{ backgroundImage: `url(${customerAssets.sidebarIllustration})` }}
              />
            )}
            <div
              className={cn('flex items-center', collapsed ? 'justify-center' : 'justify-between')}
            >
              {!collapsed && (
                <Image
                  src={customerAssets.desktopFooterLogo}
                  alt="The Tamiym Workshop"
                  width={125}
                  height={32}
                  className="h-8 w-[125px] object-contain"
                />
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    onClick={handleLogout}
                    className="h-10 w-10 rounded-full border border-white/20 p-0 text-white hover:bg-white/10"
                  >
                    <span className="sr-only">Logout</span>
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M10 17 15 12 10 7" />
                      <path d="M15 12H3" />
                      <path d="M20 4v16" />
                    </svg>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Sign out</TooltipContent>
              </Tooltip>
            </div>

            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={cn(
                'group flex h-9 w-full items-center gap-2 border-t border-white/10 pt-3 text-xs font-medium uppercase tracking-[0.2em] text-white/50 transition hover:text-white focus-visible:text-white focus-visible:outline-none',
                collapsed ? 'justify-center' : 'justify-start px-1'
              )}
            >
              <svg
                viewBox="0 0 24 24"
                className={cn(
                  'h-4 w-4 shrink-0 transition-transform group-hover:-translate-x-0.5',
                  collapsed && 'rotate-180 group-hover:translate-x-0.5'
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
              {!collapsed && <span aria-hidden="true">Collapse</span>}
            </button>
          </div>
        </aside>

        <section className="min-h-screen flex-1">
          <EmailVerificationBanner />
          <div className="mx-auto max-w-[1100px] px-4 pb-20 pt-4 sm:px-6 lg:px-10 lg:pb-24 lg:pt-[48px]">
            <div className="flex items-center justify-between lg:hidden">
              <Image
                src={customerAssets.mobileHeaderLogo}
                alt="The Tamiym Workshop"
                width={70}
                height={18}
                className="h-[18px] w-[70px] object-contain"
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="enabled:hover:bg-black/5 transition rounded-full p-1.5"
                >
                  <BellIcon />
                </button>
                <button
                  type="button"
                  className="enabled:hover:bg-black/5 transition rounded-full p-1.5"
                >
                  <MenuIcon />
                </button>
              </div>
            </div>

            {children}
          </div>
        </section>
      </div>
    </main>
  );
}

/** Whole units by default; `withMinorUnits` writes the kobo too (TTW-278). */
export function formatCurrency(
  amount: number,
  currency: string,
  { withMinorUnits = false }: { withMinorUnits?: boolean } = {}
) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency,
    minimumFractionDigits: withMinorUnits ? 2 : 0,
    maximumFractionDigits: withMinorUnits ? 2 : 0,
  }).format(amount);
}

export function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 10.5 12 4l9 6.5" />
      <path d="M5 9.5V20h5v-6h4v6h5V9.5" />
    </svg>
  );
}

export function GridIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" />
      <rect x="4" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </svg>
  );
}

export function PenIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m3 21 3.7-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L3 21Z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  );
}

export function TruckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M10 17H5V6h9v11h-1" />
      <path d="M14 9h4l3 3v5h-2" />
      <circle cx="7.5" cy="17.5" r="1.5" />
      <circle cx="17.5" cy="17.5" r="1.5" />
    </svg>
  );
}

export function CreditCardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18" />
    </svg>
  );
}

export function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="9" cy="19" r="1.5" />
      <circle cx="17" cy="19" r="1.5" />
      <path d="M3 5h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H7" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 8a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}
