import { readFileSync } from 'node:fs';
import path from 'node:path';

// Auth pages must use theme tokens, not raw red/emerald Tailwind colours (TTW-380).
const AUTH_PAGES = [
  'app/auth/login/page.tsx',
  'app/auth/register/page.tsx',
  'app/auth/forgot-password/page.tsx',
  'app/reset-password/page.tsx',
  'app/verify-email/page.tsx',
];

describe('auth pages colours', () => {
  it.each(AUTH_PAGES)('%s has no raw red/emerald colour', (file) => {
    const source = readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(source).not.toMatch(/\b(?:bg|text|border)-(?:red|emerald)-\d/);
  });
});

describe('boundary pages', () => {
  it.each(['app/error.tsx', 'app/global-error.tsx', 'app/loading.tsx'])('%s exists', (file) => {
    expect(() => readFileSync(path.join(__dirname, '..', file), 'utf8')).not.toThrow();
  });
});

describe('public folder', () => {
  it.each(['file.svg', 'globe.svg', 'next.svg', 'vercel.svg', 'window.svg'])(
    'no default Next.js asset %s',
    (file) => {
      expect(() => readFileSync(path.join(__dirname, '..', 'public', file))).toThrow();
    }
  );
});
