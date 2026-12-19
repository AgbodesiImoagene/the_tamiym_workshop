import type { Metadata } from 'next';

// The token travels in the URL fragment: never send the page on as a referrer, and keep it out of
// search indexes (TTW-351). Same stance as the invitation page.
export const metadata: Metadata = {
  title: 'Confirm your new email | Tamiym Admin',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function ConfirmEmailChangeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
