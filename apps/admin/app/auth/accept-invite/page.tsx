'use client';

import { authApi } from '@/lib/auth';
import {
  ACCEPT_ERROR_MESSAGES,
  acceptInvitationSchema,
  classifyAcceptError,
  readInvitationToken,
  type AcceptInvitationValues,
} from '@/lib/admin-invitation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AuthPageShell,
  Button,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormProvider,
  Input,
} from '@tamiym/ui';

type Status = 'loading' | 'form' | 'success' | 'invalid-link';

/**
 * TTW-315: where an invited admin chooses a password. Public and outside the admin shell, like
 * `/auth/login`. The token is in the URL fragment, so no server, proxy or CDN ever sees it. It is
 * read once, then removed from the address bar and history; reloading the page therefore asks
 * the person to open the link from the email again.
 */
export default function AcceptInvitePage() {
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  // The token lives in memory only, never in the URL. The `readOnce` guard makes the effect safe
  // when React runs it twice in development: the second run must not find an already-cleared hash.
  const [token, setToken] = useState<string | null>(null);
  const readOnce = useRef(false);

  useEffect(() => {
    if (readOnce.current) return;
    readOnce.current = true;
    const fromHash = readInvitationToken(window.location.hash);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setToken(fromHash);
    setStatus(fromHash ? 'form' : 'invalid-link');
  }, []);

  const form = useForm<AcceptInvitationValues>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });
  const { isSubmitting } = form.formState;

  const onSubmit = async (values: AcceptInvitationValues) => {
    if (!token) {
      setStatus('invalid-link');
      return;
    }
    setError(null);
    try {
      await authApi.acceptInvitation(token, values.password);
      setToken(null);
      setStatus('success');
    } catch (err) {
      const kind = classifyAcceptError(err);
      if (kind === 'invalid-link') {
        setToken(null);
        setStatus('invalid-link');
      } else {
        setError(ACCEPT_ERROR_MESSAGES[kind]);
      }
    }
  };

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
        description="Invitation links work once and stay valid for 3 days."
        cardWidthClassName="max-w-md"
      >
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">
            This invitation link is invalid or has expired. If you reloaded this page, open the link
            from your email again. Otherwise ask an admin to send you a new invitation.
          </p>
        </div>
      </AuthPageShell>
    );
  }

  if (status === 'success') {
    return (
      <AuthPageShell
        eyebrow="Admin access"
        title="Your account is ready"
        description="Sign in to finish setting up two-factor authentication."
        cardWidthClassName="max-w-md"
      >
        <div className="space-y-4">
          <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm text-emerald-800">
              Your password is set. At your first sign-in you will connect an authenticator app and
              save your recovery codes.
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
      title="Choose your password"
      description="You were invited to the admin console. Pick a strong password you have not used elsewhere."
      cardWidthClassName="max-w-md"
    >
      <FormProvider {...form}>
        <form className="space-y-6" onSubmit={form.handleSubmit(onSubmit)}>
          {error ? (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          ) : null}

          <div className="space-y-4">
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <div className="relative">
                    <FormControl>
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        className="pr-16"
                        {...field}
                      />
                    </FormControl>
                    <button
                      type="button"
                      onClick={() => setShowPassword((current: boolean) => !current)}
                      aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-muted-foreground transition hover:text-foreground"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm password</FormLabel>
                  <FormControl>
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Saving...' : 'Create my account'}
          </Button>
        </form>
      </FormProvider>
    </AuthPageShell>
  );
}
