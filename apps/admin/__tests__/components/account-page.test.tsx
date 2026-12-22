/** TTW-379: the "Sign-in email" password field is never pre-filled, by the browser or by data. */
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AdminAccountPage from '@/app/admin/account/page';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
  usePathname: () => '/admin/account',
}));
jest.mock('@/components/admin-shell', () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/lib/account', () => ({
  ...jest.requireActual('@/lib/account'),
  getMyProfile: jest.fn().mockResolvedValue({
    id: 'u1',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Admin',
    phone: null,
    // A misbehaving API: the page must still never put this in a password field.
    password: 'leaked-secret',
    passwordHash: '$2b$10$leakedleakedleakedleakedleakedleakedleakedleaked',
  }),
}));
jest.mock('@/lib/account-email', () => ({
  ...jest.requireActual('@/lib/account-email'),
  getPendingEmailChange: jest.fn().mockResolvedValue(null),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminAccountPage />
    </QueryClientProvider>
  );
}

describe('Admin account page, Sign-in email card', () => {
  it('leaves the current password empty and blocks browser autofill', async () => {
    renderPage();
    await screen.findByDisplayValue('Ada');
    const field = document.getElementById('account-email-password') as HTMLInputElement;
    expect(field).not.toBeNull();
    expect(field.type).toBe('password');
    expect(field.value).toBe('');
    // "current-password" invites the browser to fill the saved password.
    expect(field.getAttribute('autocomplete')).toBe('new-password');
  });

  it('never puts a password or hash in any field of the page', async () => {
    renderPage();
    await screen.findByDisplayValue('Ada');
    const values = Array.from(document.querySelectorAll('input')).map((i) => i.value);
    expect(values.join('|')).not.toMatch(/leaked/);
  });
});
