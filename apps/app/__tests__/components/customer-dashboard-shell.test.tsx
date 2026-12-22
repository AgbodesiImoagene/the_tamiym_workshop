/**
 * The sidebar must never show a made-up user name while the account is loading.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { TooltipProvider } from '@tamiym/ui';
import { CustomerDashboardShell } from '@/components/customer-dashboard-shell';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/components/email-verification-banner', () => ({
  EmailVerificationBanner: () => null,
}));
jest.mock('@/lib/auth', () => ({ authApi: { logout: jest.fn() } }));

function renderShell(displayName: string | undefined) {
  return render(
    <TooltipProvider>
      <CustomerDashboardShell activeNav="home" displayName={displayName}>
        <p>content</p>
      </CustomerDashboardShell>
    </TooltipProvider>
  );
}

describe('CustomerDashboardShell user name', () => {
  it('shows the real name once it is known', () => {
    renderShell('Ada');
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });

  it('shows no name, and a loading placeholder, while the user is not loaded', () => {
    renderShell(undefined);
    expect(screen.queryByText('Borngreat')).not.toBeInTheDocument();
    expect(screen.getByTestId('sidebar-user-loading')).toBeInTheDocument();
  });

  it('pins the sidebar to the window height, so it does not stretch with a long page', () => {
    renderShell('Ada');
    const aside = document.querySelector('aside');
    expect(aside).not.toBeNull();
    const classes = aside?.className.split(/\s+/) ?? [];
    // Pinned while the page scrolls, as tall as the window, never as tall as the content.
    expect(classes).toEqual(expect.arrayContaining(['sticky', 'top-0', 'h-screen', 'self-start']));
    expect(classes).not.toContain('min-h-screen');
    // On a short window its own content scrolls instead of being cut off.
    expect(classes).toContain('overflow-y-auto');
  });
});

describe('CustomerDashboardShell collapsible sidebar (TTW-376)', () => {
  beforeEach(() => window.localStorage.clear());

  it('starts expanded, with a button to collapse', () => {
    renderShell('Ada');
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('aside')?.className).toContain('w-[300px]');
  });

  it('collapses to icons only, keeping the links reachable by name', () => {
    renderShell('Ada');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    const aside = document.querySelector('aside');
    expect(aside?.className).toContain('w-[80px]');
    expect(aside?.className).not.toContain('w-[300px]');
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'href',
      '/dashboard/orders'
    );
    expect(screen.queryByText('Ada')).not.toBeInTheDocument();
  });

  it('expands again', () => {
    renderShell('Ada');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(document.querySelector('aside')?.className).toContain('w-[300px]');
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });

  it('remembers the choice after a reload', () => {
    const first = renderShell('Ada');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    first.unmount();
    renderShell('Ada');
    expect(document.querySelector('aside')?.className).toContain('w-[80px]');
  });
});
