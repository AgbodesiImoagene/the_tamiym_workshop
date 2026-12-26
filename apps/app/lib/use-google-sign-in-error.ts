import { useEffect, useState, useSyncExternalStore } from 'react';
import { GOOGLE_SIGN_IN_ERROR_MESSAGES } from '@/lib/auth';

const subscribe = () => () => {};
const serverSnapshot = () => null;

function readFromUrl(): string | null {
  const code = new URLSearchParams(window.location.search).get('error');
  if (!code) return null;
  return GOOGLE_SIGN_IN_ERROR_MESSAGES[code] ?? 'Sign-in failed. Please try again.';
}

/**
 * The message for the `?error=` a failed Google sign-in comes back with, and the parameter taken
 * out of the address bar. The server cannot see it, so it only appears after hydration (TTW-402).
 */
export function useGoogleSignInError(): string | null {
  // Read once: the message must outlive the removal of the parameter below.
  const [snapshot] = useState(() => {
    let message: string | null | undefined;
    return () => (message === undefined ? (message = readFromUrl()) : message);
  });
  const message = useSyncExternalStore(subscribe, snapshot, serverSnapshot);

  // Declared after the store above, whose own effect reads the address first.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).get('error')) return;
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  return message;
}
