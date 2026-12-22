'use client';

import { Button } from '@tamiym/ui';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-3xl font-bold tracking-[-0.03em] text-tamiym-blue">
        Something went wrong
      </h1>
      <p className="text-base leading-[1.6] text-black/75">
        We could not load this page. Please try again in a moment.
      </p>
      <Button type="button" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
