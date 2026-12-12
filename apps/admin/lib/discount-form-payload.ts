import { CurrencyCode, DiscountType } from '@tamiym/types';

export type DiscountFormValues = {
  code: string;
  type: DiscountType | `${DiscountType}`;
  valuePercent: string;
  valueAmount: string;
  minOrderAmount: string;
  startAt: string;
  endAt: string;
  maxRedemptions: string;
};

function fromDateTimeInput(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

/**
 * Body fields of the discount form (TTW-333). When editing (PATCH), an emptied
 * optional field is sent as `null` so the API clears it: `undefined` is dropped
 * from the JSON and would leave the old value in place. When creating, an empty
 * field is left out. The percent, the amount and the currency are never null.
 */
export function buildDiscountFormPayload(
  form: DiscountFormValues,
  editing: true
): DiscountFormPayload<null>;
export function buildDiscountFormPayload(
  form: DiscountFormValues,
  editing: false
): DiscountFormPayload<undefined>;
export function buildDiscountFormPayload(
  form: DiscountFormValues,
  editing: boolean
): DiscountFormPayload<null> | DiscountFormPayload<undefined>;
export function buildDiscountFormPayload(form: DiscountFormValues, editing: boolean) {
  return editing ? build(form, null) : build(form, undefined);
}

type DiscountFormPayload<E extends null | undefined> = {
  code: string | E;
  valuePercent: number | undefined;
  valueAmount: number | undefined;
  currency: CurrencyCode | undefined;
  minOrderAmount: number | E;
  startAt: string | E;
  endAt: string | E;
  maxRedemptions: number | E;
};

function build<E extends null | undefined>(
  form: DiscountFormValues,
  empty: E
): DiscountFormPayload<E> {
  return {
    code: form.code.trim() || empty,
    valuePercent:
      form.type === DiscountType.PERCENTAGE && form.valuePercent
        ? Number(form.valuePercent)
        : undefined,
    valueAmount:
      form.type !== DiscountType.PERCENTAGE && form.valueAmount
        ? Number(form.valueAmount)
        : undefined,
    currency: form.type === DiscountType.FIXED ? CurrencyCode.NGN : undefined,
    minOrderAmount: form.minOrderAmount ? Number(form.minOrderAmount) : empty,
    startAt: fromDateTimeInput(form.startAt) ?? empty,
    endAt: fromDateTimeInput(form.endAt) ?? empty,
    maxRedemptions: form.maxRedemptions ? Number(form.maxRedemptions) : empty,
  };
}

/**
 * The percent (or the amount) cannot be emptied: the API ignores a missing value, so an
 * emptied field would look saved while the old value stayed. Returns a message, or null.
 */
export function validateDiscountFormValue(
  form: Pick<DiscountFormValues, 'type' | 'valuePercent' | 'valueAmount'>
): string | null {
  if (form.type === DiscountType.PERCENTAGE) {
    return form.valuePercent.trim() ? null : 'Enter the percent off.';
  }
  return form.valueAmount.trim() ? null : 'Enter the amount off.';
}
