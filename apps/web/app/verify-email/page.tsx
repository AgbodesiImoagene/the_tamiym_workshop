'use client';

import { fundraisingEnabled } from '@/lib/features';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { ApiError, authApi } from '@/lib/auth';
import { AuthAlert } from '@/components/auth-alert';
import { getSafeRedirectPath } from '@/lib/redirect-path';
import { AuthPageShell, Button, Input } from '@tamiym/ui';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = getSafeRedirectPath(searchParams.get('next'), '/');
  const tokenFromQuery = searchParams.get('token') || '';
  const [token, setToken] = useState(tokenFromQuery);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // A new link in the URL replaces the token in the field.
  const [linkToken, setLinkToken] = useState(tokenFromQuery);
  if (linkToken !== tokenFromQuery) {
    setLinkToken(tokenFromQuery);
    setToken(tokenFromQuery);
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    if (!token.trim()) {
      setError('Paste the verification token from your email.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const result = await authApi.verifyEmail(token.trim());
      setMessage(result.message);
      router.replace(next);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message || 'Verification failed. The link may be expired.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPageShell
      eyebrow="Email verification"
      title="Confirm your email"
      description={
        fundraisingEnabled
          ? 'Use the token from your verification email to unlock fundraiser checkout.'
          : 'Use the token from your verification email to confirm your account.'
      }
      cardWidthClassName="max-w-md"
    >
      <form className="space-y-4" onSubmit={(event) => void handleVerify(event)}>
        {error ? <AuthAlert variant="error">{error}</AuthAlert> : null}
        {message ? <AuthAlert variant="success">{message}</AuthAlert> : null}
        <label className="space-y-2 text-sm font-medium">
          <span>Verification token</span>
          <span className="block text-xs font-normal text-muted-foreground">
            Opening the link in your email fills this in for you. Only paste the token if the link
            does not work.
          </span>
          <Input
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste token"
            autoComplete="one-time-code"
          />
        </label>
        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? 'Verifying…' : 'Verify email'}
        </Button>
      </form>
    </AuthPageShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
