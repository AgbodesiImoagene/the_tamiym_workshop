import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  IN_FLIGHT_PROVIDER_REF_PREFIX,
  publicProviderRef,
} from './refund-provider-ref';

describe('publicProviderRef', () => {
  it('keeps a Paystack refund id', () => {
    expect(publicProviderRef('1234567')).toBe('1234567');
  });

  it('hides the in-flight placeholder and an empty value', () => {
    expect(publicProviderRef(`${IN_FLIGHT_PROVIDER_REF_PREFIX}r1`)).toBeNull();
    expect(publicProviderRef('')).toBeNull();
    expect(publicProviderRef(null)).toBeNull();
    expect(publicProviderRef(undefined)).toBeNull();
  });

  it('uses the prefix refunds.service writes (a change there must change this)', () => {
    const source = fs.readFileSync(
      path.join(__dirname, 'refunds.service.ts'),
      'utf8',
    );
    expect(source).toContain(`\`${IN_FLIGHT_PROVIDER_REF_PREFIX}\${`);
  });
});
