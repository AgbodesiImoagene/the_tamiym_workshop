/** TTW-377: the admin sidebar can be collapsed to a slim column, and remembers it. */
import { fireEvent, render, screen } from '@testing-library/react';
import { AdminShell } from '@/components/admin-shell';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
  usePathname: () => '/admin',
}));
jest.mock('@/lib/admin-permissions', () => ({
  useMyAdminPermissions: () => ({
    isLoading: false,
    isError: false,
    can: () => true,
    held: new Set<string>(),
    refetch: jest.fn(),
  }),
}));
jest.mock('@/lib/auth', () => ({
  authApi: {
    getMe: jest.fn().mockResolvedValue({
      id: 'u1',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Admin',
      role: 'ADMIN',
    }),
    logout: jest.fn(),
  },
}));

async function renderShell() {
  render(
    <AdminShell activeNav="overview" title="Overview">
      <p>content</p>
    </AdminShell>
  );
  return screen.findByRole('button', { name: /sidebar$/i });
}

function sidebar() {
  return document.getElementById('admin-sidebar') as HTMLElement;
}

describe('AdminShell collapsible sidebar (TTW-377)', () => {
  beforeEach(() => window.localStorage.clear());

  it('starts expanded, with a button to collapse', async () => {
    const toggle = await renderShell();
    expect(toggle).toHaveAccessibleName('Collapse sidebar');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Operations Console')).toBeInTheDocument();
  });

  it('collapses to a slim column, keeping every link reachable by name', async () => {
    const toggle = await renderShell();
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(sidebar().dataset.collapsed).toBe('true');
    expect(screen.queryByText('Operations Console')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Orders/ })).toHaveAttribute('href', '/admin/orders');
    expect(screen.getByRole('link', { name: /My account/ })).toHaveAttribute(
      'href',
      '/admin/account'
    );
  });

  it('expands again', async () => {
    const toggle = await renderShell();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(sidebar().dataset.collapsed).toBe('false');
    expect(screen.getByText('Operations Console')).toBeInTheDocument();
  });

  it('remembers the choice on the next visit', async () => {
    const toggle = await renderShell();
    fireEvent.click(toggle);
    document.body.innerHTML = '';
    await renderShell();
    expect(sidebar().dataset.collapsed).toBe('true');
  });
});
