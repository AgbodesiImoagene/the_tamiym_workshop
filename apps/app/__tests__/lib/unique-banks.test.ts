import { uniqueBanksByCode } from '@/lib/fundraising';

describe('uniqueBanksByCode', () => {
  it('keeps one entry per bank code so list keys stay unique', () => {
    const banks = [
      { code: '044', name: 'Access Bank' },
      { code: '50572', name: 'Alpha MFB' },
      { code: '50572', name: 'Alpha MFB (old)' },
      { code: '058', name: 'GTBank' },
    ];

    const result = uniqueBanksByCode(banks);

    expect(result.map((bank) => bank.code)).toEqual(['044', '50572', '058']);
    expect(result[1]?.name).toBe('Alpha MFB');
  });

  it('returns an empty list for an empty input', () => {
    expect(uniqueBanksByCode([])).toEqual([]);
  });
});
