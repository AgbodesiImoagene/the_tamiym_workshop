import type { Metadata } from 'next';

// The invitation token travels in the URL fragment: never send the page on as a referrer, and
// keep it out of search indexes (TTW-315). Same stance as the customer reset-password page.
export const metadata: Metadata = {
  title: 'Accept your invitation | Tamiym Admin',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function AcceptInviteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
