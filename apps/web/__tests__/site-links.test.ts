import { readFileSync } from 'node:fs';
import path from 'node:path';
import { appRegisterHref, appSignInHref, customerAppUrl } from '@/lib/site';

const source = (file: string) => readFileSync(path.join(__dirname, '..', file), 'utf8');

describe('sign-in and register links (TTW-381)', () => {
  it('point to the customer app, not to the web site', () => {
    expect(appSignInHref()).toBe(`${customerAppUrl}/auth/login`);
    expect(appRegisterHref()).toBe(`${customerAppUrl}/auth/register`);
  });

  // Generic call-to-action pages send the visitor to the app; the fundraiser flow keeps its
  // own web sign-in because it returns to the web checkout.
  it.each([
    'components/marketing-header.tsx',
    'components/marketing-shell.tsx',
    'app/page.tsx',
    'app/not-found.tsx',
    'app/solutions/bulk/page.tsx',
  ])('%s does not link to the web /auth pages', (file) => {
    expect(source(file)).not.toMatch(/web(?:Login|Register)WithNext/);
  });
});
