/** TTW-291: signing out asks the open page first. */
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@tamiym/ui';
import { CustomerDashboardShell } from '@/components/customer-dashboard-shell';
import { authApi } from '@/lib/auth';
import { setLeaveGuard } from '@/lib/leave-guard';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/auth', () => ({ authApi: { logout: jest.fn().mockResolvedValue(undefined) } }));
jest.mock('@/components/email-verification-banner', () => ({
  EmailVerificationBanner: () => null,
}));

function signOut() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <CustomerDashboardShell activeNav="design" displayName="Dev">
          <p>page</p>
        </CustomerDashboardShell>
      </TooltipProvider>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
}

describe('the sign-out button and unsaved work', () => {
  beforeEach(() => jest.clearAllMocks());

  it('stays signed in when the open page says no', () => {
    const release = setLeaveGuard(() => false);
    signOut();
    release();

    expect(authApi.logout).not.toHaveBeenCalled();
  });

  it('signs out when no page holds anything', () => {
    signOut();

    expect(authApi.logout).toHaveBeenCalled();
  });
});
