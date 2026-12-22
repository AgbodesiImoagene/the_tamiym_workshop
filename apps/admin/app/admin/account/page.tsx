'use client';

import { AdminShell } from '@/components/admin-shell';
import {
  changeMyPassword,
  getMyProfile,
  passwordFormSchema,
  profileFormSchema,
  toProfilePayload,
  updateMyProfile,
  type PasswordFormValues,
  type ProfileFormValues,
} from '@/lib/account';
import {
  cancelEmailChange,
  emailChangeFormSchema,
  getPendingEmailChange,
  requestEmailChange,
  type EmailChangeFormValues,
} from '@/lib/account-email';
import { authApi } from '@/lib/auth';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Skeleton,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-red-700">
      {message}
    </p>
  );
}

function ProfileCard() {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const profileQuery = useQuery({ queryKey: ['admin-my-profile'], queryFn: getMyProfile });
  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { firstName: '', lastName: '', phone: '' },
  });
  const { errors } = form.formState;

  useEffect(() => {
    const profile = profileQuery.data;
    if (profile) {
      form.reset({
        firstName: profile.firstName ?? '',
        lastName: profile.lastName ?? '',
        phone: profile.phone ?? '',
      });
    }
  }, [profileQuery.data, form]);

  const mutation = useMutation({
    mutationFn: (values: ProfileFormValues) => updateMyProfile(toProfilePayload(values)),
    onSuccess: (profile) => {
      queryClient.setQueryData(['admin-my-profile'], profile);
      setSaved(true);
    },
  });

  return (
    <Card className="rounded-3xl border-black/8">
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          Your name and phone number. The email address cannot be changed here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {profileQuery.isLoading ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        ) : profileQuery.isError ? (
          <div className="flex items-center gap-3">
            <p role="alert" className="text-sm text-red-700">
              We could not load your profile.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-lg"
              onClick={() => void profileQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <form
            className="space-y-4"
            noValidate
            onSubmit={form.handleSubmit((values) => {
              setSaved(false);
              mutation.mutate(values);
            })}
          >
            <div className="space-y-2">
              <Label htmlFor="account-email">Email</Label>
              <Input
                id="account-email"
                value={profileQuery.data?.email ?? ''}
                readOnly
                disabled
                className="rounded-xl"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="account-first-name">First name</Label>
                <Input
                  id="account-first-name"
                  autoComplete="given-name"
                  aria-invalid={errors.firstName ? true : undefined}
                  aria-describedby={errors.firstName ? 'account-first-name-error' : undefined}
                  className="rounded-xl"
                  {...form.register('firstName')}
                />
                <FieldError id="account-first-name-error" message={errors.firstName?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-last-name">Last name</Label>
                <Input
                  id="account-last-name"
                  autoComplete="family-name"
                  aria-invalid={errors.lastName ? true : undefined}
                  aria-describedby={errors.lastName ? 'account-last-name-error' : undefined}
                  className="rounded-xl"
                  {...form.register('lastName')}
                />
                <FieldError id="account-last-name-error" message={errors.lastName?.message} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-phone">Phone</Label>
              <Input
                id="account-phone"
                type="tel"
                autoComplete="tel"
                placeholder="+2348012345678"
                aria-invalid={errors.phone ? true : undefined}
                aria-describedby={errors.phone ? 'account-phone-error' : undefined}
                className="rounded-xl"
                {...form.register('phone')}
              />
              <FieldError id="account-phone-error" message={errors.phone?.message} />
            </div>
            {mutation.isError ? (
              <p role="alert" className="text-sm text-red-700">
                {mutation.error.message || 'We could not save your profile.'}
              </p>
            ) : null}
            {saved ? (
              <p role="status" className="text-sm text-green-700">
                Profile saved.
              </p>
            ) : null}
            <Button type="submit" className="rounded-xl" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save profile'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function EmailCard() {
  const queryClient = useQueryClient();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const pendingQuery = useQuery({
    queryKey: ['admin-pending-email-change'],
    queryFn: getPendingEmailChange,
  });
  const form = useForm<EmailChangeFormValues>({
    resolver: zodResolver(emailChangeFormSchema),
    defaultValues: { newEmail: '', currentPassword: '', totp: '' },
  });
  const { errors } = form.formState;

  const requestMutation = useMutation({
    mutationFn: requestEmailChange,
    onSuccess: (_data, values) => {
      setSentTo(values.newEmail);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['admin-pending-email-change'] });
    },
  });
  const cancelMutation = useMutation({
    mutationFn: cancelEmailChange,
    onSuccess: () => {
      setSentTo(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-pending-email-change'] });
    },
  });
  const pending = pendingQuery.data ?? null;

  return (
    <Card className="rounded-3xl border-black/8">
      <CardHeader>
        <CardTitle>Sign-in email</CardTitle>
        <CardDescription>
          We send a confirmation link to the new address. Your sign-in email stays the same until
          you use it, and you are then signed out everywhere.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {pending ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3"
          >
            <p className="text-sm text-amber-900">
              Waiting for you to confirm <strong>{pending.newEmail}</strong>. The link expires at{' '}
              {new Date(pending.expiresAt).toLocaleTimeString()}.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-lg"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              {cancelMutation.isPending ? 'Cancelling…' : 'Cancel the change'}
            </Button>
          </div>
        ) : null}
        {cancelMutation.isError ? (
          <p role="alert" className="text-sm text-red-700">
            {cancelMutation.error.message || 'We could not cancel the change.'}
          </p>
        ) : null}
        {sentTo && !pending ? (
          <p role="status" className="text-sm text-green-700">
            If that address can be used, a confirmation link is on its way.
          </p>
        ) : null}
        <form
          className="space-y-4"
          noValidate
          onSubmit={form.handleSubmit((values) => {
            setSentTo(null);
            requestMutation.mutate(values);
          })}
        >
          <div className="space-y-2">
            <Label htmlFor="account-new-email">New email address</Label>
            <Input
              id="account-new-email"
              type="email"
              autoComplete="off"
              aria-invalid={errors.newEmail ? true : undefined}
              aria-describedby={errors.newEmail ? 'account-new-email-error' : undefined}
              className="rounded-xl"
              {...form.register('newEmail')}
            />
            <FieldError id="account-new-email-error" message={errors.newEmail?.message} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="account-email-password">Current password</Label>
              <Input
                id="account-email-password"
                type="password"
                // TTW-379: "new-password" stops the browser from filling the saved password here.
                autoComplete="new-password"
                aria-invalid={errors.currentPassword ? true : undefined}
                aria-describedby={
                  errors.currentPassword ? 'account-email-password-error' : undefined
                }
                className="rounded-xl"
                {...form.register('currentPassword')}
              />
              <FieldError
                id="account-email-password-error"
                message={errors.currentPassword?.message}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-email-totp">Authenticator code</Label>
              <Input
                id="account-email-totp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                aria-invalid={errors.totp ? true : undefined}
                aria-describedby={errors.totp ? 'account-email-totp-error' : undefined}
                className="rounded-xl"
                {...form.register('totp')}
              />
              <FieldError id="account-email-totp-error" message={errors.totp?.message} />
            </div>
          </div>
          {requestMutation.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {requestMutation.error.message || 'We could not start the change.'}
            </p>
          ) : null}
          <Button type="submit" className="rounded-xl" disabled={requestMutation.isPending}>
            {requestMutation.isPending ? 'Sending…' : 'Send confirmation link'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordCard() {
  const router = useRouter();
  const form = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const { errors } = form.formState;

  const mutation = useMutation({
    mutationFn: (values: PasswordFormValues) =>
      changeMyPassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    onSuccess: async () => {
      form.reset();
      // The API ends every session of the account when the password changes (TTW-179): the
      // admin signs in again with the new password. The logout call may be refused (401).
      try {
        await authApi.logout();
      } catch {
        // Already signed out by the API.
      }
      router.replace('/auth/login?passwordChanged=1');
    },
  });

  return (
    <Card className="rounded-3xl border-black/8">
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          After a change, you are signed out everywhere and sign in again with the new password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          noValidate
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <div className="space-y-2">
            <Label htmlFor="account-current-password">Current password</Label>
            <Input
              id="account-current-password"
              type="password"
              autoComplete="current-password"
              aria-invalid={errors.currentPassword ? true : undefined}
              aria-describedby={
                errors.currentPassword ? 'account-current-password-error' : undefined
              }
              className="rounded-xl"
              {...form.register('currentPassword')}
            />
            <FieldError
              id="account-current-password-error"
              message={errors.currentPassword?.message}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="account-new-password">New password</Label>
            <Input
              id="account-new-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors.newPassword ? true : undefined}
              aria-describedby={errors.newPassword ? 'account-new-password-error' : undefined}
              className="rounded-xl"
              {...form.register('newPassword')}
            />
            <FieldError id="account-new-password-error" message={errors.newPassword?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="account-confirm-password">Confirm new password</Label>
            <Input
              id="account-confirm-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors.confirmPassword ? true : undefined}
              aria-describedby={
                errors.confirmPassword ? 'account-confirm-password-error' : undefined
              }
              className="rounded-xl"
              {...form.register('confirmPassword')}
            />
            <FieldError
              id="account-confirm-password-error"
              message={errors.confirmPassword?.message}
            />
          </div>
          {mutation.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {mutation.error.message || 'We could not change your password.'}
            </p>
          ) : null}
          <Button type="submit" className="rounded-xl" disabled={mutation.isPending}>
            {mutation.isPending ? 'Changing…' : 'Change password'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function AdminAccountPage() {
  return (
    <AdminShell
      activeNav="account"
      title="My account"
      description="Update your own name, phone number, sign-in email and password."
    >
      <div className="grid max-w-3xl gap-6">
        <ProfileCard />
        <EmailCard />
        <PasswordCard />
      </div>
    </AdminShell>
  );
}
