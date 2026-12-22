import { readFileSync } from 'node:fs';
import path from 'node:path';
import { marketingAssets } from '@/lib/assets';

const read = (file: string) => readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');

describe('footer social icons (TTW-380)', () => {
  it('draws the Instagram lens and dot, not only the outer square', () => {
    const paths = read(marketingAssets.socialInstagram).match(/<path /g) ?? [];
    expect(paths.length).toBeGreaterThanOrEqual(3);
  });

  it('draws the YouTube play triangle, not only the outer shape', () => {
    const paths = read(marketingAssets.socialYoutube).match(/<(?:path|polygon) /g) ?? [];
    expect(paths.length).toBeGreaterThanOrEqual(2);
  });
});

describe('footer payment logos (TTW-380)', () => {
  it('does not list PayPal: Paystack is the only payment provider', () => {
    expect(Object.keys(marketingAssets)).not.toContain('paymentPaypal');
  });
});
