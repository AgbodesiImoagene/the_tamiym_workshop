'use client';

import './globals.css';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en-NG">
      <body className="min-h-screen bg-background text-foreground antialiased">
        <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
          <h1 className="text-3xl font-bold tracking-[-0.03em] text-tamiym-blue">
            Something went wrong
          </h1>
          <p className="text-base leading-[1.6] text-black/75">
            The site could not load. Please try again in a moment.
          </p>
          <button
            type="button"
            onClick={reset}
            className="enabled:hover:bg-accent-500 transition inline-flex rounded-lg bg-accent px-5 py-3 text-sm font-bold text-tamiym-blue"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
