import { cmToMm, mmToCm, parseSizeCm } from '@/lib/product-real-size';

describe('product real size (TTW-374)', () => {
  it('turns centimetres into whole millimetres', () => {
    expect(cmToMm(70)).toBe(700);
    expect(cmToMm(27.5)).toBe(275);
    expect(cmToMm(0.1 + 0.2)).toBe(3);
  });

  it('shows millimetres as centimetres, empty when unset', () => {
    expect(mmToCm(700)).toBe('70');
    expect(mmToCm(275)).toBe('27.5');
    expect(mmToCm(null)).toBe('');
    expect(mmToCm(undefined)).toBe('');
  });

  describe('parseSizeCm', () => {
    it('reads an empty field as not set', () => {
      expect(parseSizeCm('')).toEqual({ ok: true, mm: undefined });
      expect(parseSizeCm('   ')).toEqual({ ok: true, mm: undefined });
    });

    it('accepts a dot or a comma as the decimal separator', () => {
      expect(parseSizeCm('27.5')).toEqual({ ok: true, mm: 275 });
      expect(parseSizeCm('27,5')).toEqual({ ok: true, mm: 275 });
    });

    it.each(['0', '-3', 'abc', '1e3', '0.04'])('refuses %j', (value) => {
      expect(parseSizeCm(value).ok).toBe(false);
    });
  });
});
