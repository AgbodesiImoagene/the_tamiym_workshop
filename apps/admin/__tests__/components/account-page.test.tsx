/** TTW-379: the "Sign-in email" password field is never pre-filled, by the browser or by data. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AdminAccountPage from '@/app/admin/account/page';
import { requestEmailChange } from '@/lib/account-email';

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
  requestEmailChange: jest.fn().mockResolvedValue(undefined),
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
    // The only fields that hold a secret are empty, whatever the profile carries.
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
      expect(input.value).toBe('');
    }
  });

  it('still sends what the admin types, and is empty again after sending', async () => {
    renderPage();
    await screen.findByDisplayValue('Ada');
    const change = (id: string, value: string) =>
      fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
    change('account-new-email', 'new.address@example.com');
    change('account-email-password', 'Typed!Passw0rd');
    change('account-email-totp', '123456');

    fireEvent.submit(
      (document.getElementById('account-email-password') as HTMLInputElement).closest('form')!
    );

    await waitFor(() => expect(requestEmailChange).toHaveBeenCalled());
    expect(jest.mocked(requestEmailChange).mock.calls[0][0]).toMatchObject({
      newEmail: 'new.address@example.com',
      currentPassword: 'Typed!Passw0rd',
      totp: '123456',
    });
    await waitFor(() =>
      expect((document.getElementById('account-email-password') as HTMLInputElement).value).toBe('')
    );
  });
});
