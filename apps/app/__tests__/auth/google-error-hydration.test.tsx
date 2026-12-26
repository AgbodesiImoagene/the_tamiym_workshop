/**
 * TTW-402: the server does not see the `?error=` a Google redirect brings back, so the first
 * browser render must match the server's before the message appears.
 */
import { act, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import LoginPage from '@/app/auth/login/page';
import RegisterPage from '@/app/auth/register/page';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

describe.each([
  ['login', LoginPage],
  ['register', RegisterPage],
])('%s page after a failed Google sign-in', (path, Page) => {
  it('hydrates cleanly, shows the message and removes the code from the address', async () => {
    window.history.replaceState(null, '', `/auth/${path}`);
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Page />);
    document.body.appendChild(container);
    window.history.replaceState(null, '', `/auth/${path}?error=google_unavailable`);

    const onRecoverableError = jest.fn();
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, <Page />, { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(screen.getByText('Google sign-in is not available right now.')).toBeInTheDocument();
    expect(window.location.search).toBe('');

    act(() => root.unmount());
    container.remove();
  });
});
