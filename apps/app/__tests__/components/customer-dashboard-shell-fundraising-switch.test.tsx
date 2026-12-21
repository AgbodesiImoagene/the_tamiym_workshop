/**
 * TTW-360: with NEXT_PUBLIC_FUNDRAISING_ENABLED=false the workspace offers no Fundraiser entry and
 * sends its pages back to the dashboard.
 */
import { render, screen } from '@testing-library/react';
import { TooltipProvider } from '@tamiym/ui';
import { CustomerDashboardShell } from '@/components/customer-dashboard-shell';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/components/email-verification-banner', () => ({
  EmailVerificationBanner: () => null,
}));
jest.mock('@/lib/auth', () => ({ authApi: { logout: jest.fn() } }));
let mockEnabled = true;
jest.mock('@/lib/features', () => ({
  get fundraisingEnabled() {
    return mockEnabled;
  },
}));

function renderShell() {
  render(
    <TooltipProvider>
      <CustomerDashboardShell activeNav="home" displayName="Ada">
        <p>content</p>
      </CustomerDashboardShell>
    </TooltipProvider>
  );
}

/** The real helper with a given value of the variable (it is read when the module loads). */
function loadFeatures(value: string | undefined) {
  const original = process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED;
  if (value === undefined) delete process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED;
  else process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED = value;
  let features!: typeof import('@/lib/features');
  jest.isolateModules(() => {
    features = jest.requireActual('@/lib/features');
  });
  if (original === undefined) delete process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED;
  else process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED = original;
  return features;
}

describe('CustomerDashboardShell and the fundraising switch', () => {
  it('shows the Fundraiser entry while the switch is on', () => {
    mockEnabled = true;
    renderShell();
    expect(screen.getAllByRole('link', { name: /Fundraiser/ }).length).toBeGreaterThan(0);
  });

  it('hides it while the switch is off', () => {
    mockEnabled = false;
    renderShell();
    expect(screen.queryByRole('link', { name: /Fundraiser/ })).not.toBeInTheDocument();
  });

  it('redirects the fundraiser pages only while the switch is off', () => {
    expect(loadFeatures(undefined).fundraisingRedirects()).toEqual([]);
    expect(loadFeatures('false').fundraisingRedirects()).toEqual([
      { source: '/dashboard/fundraiser/:path*', destination: '/dashboard', permanent: false },
    ]);
  });
});
