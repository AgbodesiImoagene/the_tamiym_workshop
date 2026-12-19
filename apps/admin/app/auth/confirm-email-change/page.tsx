'use client';

import { readInvitationToken } from '@/lib/admin-invitation';
import { classifyConfirmError, confirmEmailChange } from '@/lib/account-email';
import { clearCsrfToken } from '@/lib/api';
import { AuthPageShell, Button } from '@tamiym/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

type Status = 'loading' | 'ready' | 'working' | 'success' | 'invalid-link';

const ERROR_MESSAGES = {
  'rate-limited': 'Too many attempts. Wait a few minutes, then try the button again.',
  unexpected: 'We could not confirm this address right now. Try again in a moment.',
} as const;

/**
 * TTW-351: where an admin confirms a new sign-in email. Public and outside the admin shell. The
 * token is in the URL fragment, read once and removed from the address bar. Nothing changes until
 * the person presses the button, so a mail scanner that opens the link changes nothing.
 */
export default function ConfirmEmailChangePage() {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const readOnce = useRef(false);

  useEffect(() => {
    if (readOnce.current) return;
    readOnce.current = true;
    const fromHash = readInvitationToken(window.location.hash);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setToken(fromHash);
    setStatus(fromHash ? 'ready' : 'invalid-link');
  }, []);

  async function onConfirm() {
    if (!token) {
      setStatus('invalid-link');
      return;
    }
    setError(null);
    setStatus('working');
    try {
      await confirmEmailChange(token);
      // Every session of the account just ended on the server.
      clearCsrfToken();
      setToken(null);
      setStatus('success');
    } catch (err) {
      const kind = classifyConfirmError(err);
      if (kind === 'invalid-link') {
        setToken(null);
        setStatus('invalid-link');
      } else {
        setError(ERROR_MESSAGES[kind]);
        setStatus('ready');
      }
    }
  }

  if (status === 'loading') {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (status === 'invalid-link') {
    return (
      <AuthPageShell
        eyebrow="Admin access"
        title="Link not valid"
        description="Confirmation links work once and stay valid for 1 hour."
        cardWidthClassName="max-w-md"
      >
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">
            This link is invalid or has expired. If you reloaded this page, open the link from your
            email again. Otherwise sign in and ask for the change again from My account.
          </p>
        </div>
      </AuthPageShell>
    );
  }

  if (status === 'success') {
    return (
      <AuthPageShell
        eyebrow="Admin access"
        title="Email address changed"
        description="You were signed out everywhere."
        cardWidthClassName="max-w-md"
      >
        <div className="space-y-4">
          <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm text-emerald-800">
              Sign in with your new email address. Your password and authenticator stay the same.
            </p>
          </div>
          <Button asChild className="w-full">
            <Link href="/auth/login">Sign in</Link>
          </Button>
        </div>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      eyebrow="Admin access"
      title="Confirm your new email"
      description="Use this address to sign in to the admin console from now on."
      cardWidthClassName="max-w-md"
    >
      <div className="space-y-4">
        {error ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-700">{error}</p>
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Pressing the button ends every session of the account, on every device. If you did not ask
          for this change, close this page: nothing happens until you press it.
        </p>
        <Button
          type="button"
          className="w-full"
          disabled={status === 'working'}
          onClick={() => void onConfirm()}
        >
          {status === 'working' ? 'Confirming…' : 'Confirm this address'}
        </Button>
      </div>
    </AuthPageShell>
  );
}
