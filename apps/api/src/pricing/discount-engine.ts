import { BadRequestException } from '@nestjs/common';
import { roundToMinor } from './currency-rounding';

/** TTW-096: the discount fields the engine reads. Missing fields mean "no limit". */
export interface DiscountRow {
  id: string;
  code?: string | null;
  type?: string;
  scope: string;
  valuePercent?: unknown;
  valueAmount?: unknown;
  currency?: string | null;
  minOrderAmount?: unknown;
  maxRedemptions?: number | null;
  redeemedCount?: number | null;
  variants?: { variantId: string }[];
  products?: { productId: string }[];
}

export interface DiscountLine {
  productId: string;
  variantId: string;
  quantity: number;
  /** Unit price before any discount. */
  unitBefore: number;
}

export interface AppliedDiscount {
  discountId: string;
  amountApplied: number;
}

export interface LineDiscountResult {
  unitDiscountAmount: number;
  unitFinalPrice: number;
}

function discountError(code: string, message: string) {
  return new BadRequestException({ code, message });
}

export function normalizeDiscountCode(
  code: string | null | undefined,
): string | null {
  const trimmed = code?.trim().toUpperCase();
  return trimmed ? trimmed : null;
}

/** Order of the cascade: variant, then product, then order (campaign has its own quote). */
const LEVEL_ORDER = ['VARIANT', 'PRODUCT', 'ORDER', 'CAMPAIGN'];

function appliesToLine(d: DiscountRow, line: DiscountLine): boolean {
  switch (d.scope) {
    case 'VARIANT':
      return (d.variants ?? []).some((v) => v.variantId === line.variantId);
    case 'PRODUCT':
      return (d.products ?? []).some((p) => p.productId === line.productId);
    default:
      return true;
  }
}

/** Does the discount have a subject in this cart? (ORDER scope: sitewide only.) */
function appliesToCart(d: DiscountRow, lines: DiscountLine[]): boolean {
  if (d.scope === 'ORDER') {
    return !(d.variants?.length || d.products?.length);
  }
  return lines.some((l) => appliesToLine(d, l));
}

function reduce(price: number, d: DiscountRow, currency: string): number {
  if (d.valuePercent != null) {
    return roundToMinor((price * Number(d.valuePercent)) / 100, currency);
  }
  if (d.valueAmount != null && d.currency === currency) {
    return roundToMinor(Math.min(Number(d.valueAmount), price), currency);
  }
  return 0;
}

/**
 * Pick the discounts of a quote and apply them to every unit, as a cascade
 * (TTW-096): variant, then product, then order. Percentages and FIXED amounts
 * are per unit. The minimum order amount is checked against the subtotal before
 * any discount. A discount with a code applies only to the customer who sent it;
 * if that discount cannot apply the quote is refused, whereas an automatic
 * discount that cannot apply is skipped. The usage limit read here is advisory:
 * the order enforces it with a conditional update.
 */
export function applyDiscounts(input: {
  candidates: DiscountRow[];
  lines: DiscountLine[];
  currency: string;
  requestedCode?: string | null;
}): { lines: LineDiscountResult[]; applied: AppliedDiscount[] } {
  const { lines, currency } = input;
  const requested = normalizeDiscountCode(input.requestedCode);
  const subtotalBefore = roundToMinor(
    lines.reduce((sum, l) => sum + l.unitBefore * l.quantity, 0),
    currency,
  );

  const usable = input.candidates
    .filter((d) => d.type !== 'BULK' && appliesToCart(d, lines))
    .sort(
      (a, b) => LEVEL_ORDER.indexOf(a.scope) - LEVEL_ORDER.indexOf(b.scope),
    );

  const eligible: DiscountRow[] = [];
  let codeMatched = false;
  for (const d of usable) {
    const code = normalizeDiscountCode(d.code);
    if (code && code !== requested) continue;
    const mustApply = code !== null;
    if (mustApply) codeMatched = true;
    if (d.minOrderAmount != null && subtotalBefore < Number(d.minOrderAmount)) {
      if (mustApply) {
        throw discountError(
          'DISCOUNT_MINIMUM_NOT_MET',
          'The order is below the minimum amount for this discount code',
        );
      }
      continue;
    }
    if (
      d.maxRedemptions != null &&
      (d.redeemedCount ?? 0) >= d.maxRedemptions
    ) {
      if (mustApply) {
        throw discountError(
          'DISCOUNT_EXHAUSTED',
          'This discount code has been used the maximum number of times',
        );
      }
      continue;
    }
    eligible.push(d);
  }
  if (requested && !codeMatched) {
    throw discountError(
      'DISCOUNT_CODE_INVALID',
      'This discount code is not valid for this order',
    );
  }

  const amounts = new Map<string, number>();
  const results = lines.map((line) => {
    let price = line.unitBefore;
    for (const d of eligible) {
      if (!appliesToLine(d, line)) continue;
      const off = reduce(price, d, currency);
      if (off <= 0) continue;
      price = roundToMinor(price - off, currency);
      amounts.set(
        d.id,
        roundToMinor((amounts.get(d.id) ?? 0) + off * line.quantity, currency),
      );
    }
    return {
      unitDiscountAmount: roundToMinor(line.unitBefore - price, currency),
      unitFinalPrice: price,
    };
  });
  const applied = eligible
    .filter((d) => (amounts.get(d.id) ?? 0) > 0)
    .map((d) => ({ discountId: d.id, amountApplied: amounts.get(d.id)! }));
  return { lines: results, applied };
}
