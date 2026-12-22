import type { ReactNode } from 'react';

const VARIANT_CLASSES = {
  error: 'border-error/30 bg-error/5 text-error',
  success: 'border-accent-300 bg-accent-50 text-accent-800',
} as const;

interface AuthAlertProps {
  variant: keyof typeof VARIANT_CLASSES;
  children: ReactNode;
}

/** Banner for the auth pages: an error is announced as an alert, a success as a status. */
export function AuthAlert({ variant, children }: AuthAlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl border p-4 text-sm ${VARIANT_CLASSES[variant]}`}
    >
      {children}
    </div>
  );
}
