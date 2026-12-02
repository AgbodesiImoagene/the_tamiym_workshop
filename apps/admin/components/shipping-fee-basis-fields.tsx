'use client';

import { ShippingRateBracketBasis } from '@tamiym/types';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tamiym/ui';

/** TTW-098: how a rate's fee grows with the order. FLAT = the flat fee only. */
export type FeeBasis = 'FLAT' | ShippingRateBracketBasis;

export type BracketEditRow = { minValue: string; fee: string };

/** What "Fee depends on" edits: shared by the create and the edit form of a rate (TTW-303). */
export type FeeFieldsValue = {
  feeBasis: FeeBasis;
  brackets: BracketEditRow[];
};

export const EMPTY_FEE_FIELDS: FeeFieldsValue = { feeBasis: 'FLAT', brackets: [] };

export const BASIS_LABEL: Record<FeeBasis, string> = {
  FLAT: 'Flat fee only',
  [ShippingRateBracketBasis.QUANTITY]: 'By number of items',
  [ShippingRateBracketBasis.WEIGHT_GRAMS]: 'By total weight',
};

export const BASIS_UNIT: Record<FeeBasis, string> = {
  FLAT: '',
  [ShippingRateBracketBasis.QUANTITY]: 'items',
  [ShippingRateBracketBasis.WEIGHT_GRAMS]: 'g',
};

/** The brackets of a rate form, or the reason they cannot be saved yet. */
export function readBrackets(edit: FeeFieldsValue): {
  brackets: Array<{ minValue: number; fee: number }>;
  problem: string | null;
} {
  if (edit.feeBasis === 'FLAT') return { brackets: [], problem: null };
  if (edit.brackets.length === 0) {
    return { brackets: [], problem: 'Add at least one bracket, or choose “Flat fee only”.' };
  }
  const brackets = edit.brackets.map((row) => ({
    minValue: Number(row.minValue),
    fee: Number(row.fee),
  }));
  if (edit.brackets.some((row) => !row.minValue.trim() || !row.fee.trim())) {
    return { brackets, problem: 'Fill in every bracket.' };
  }
  if (brackets.some((b) => !Number.isInteger(b.minValue) || b.minValue < 1)) {
    return { brackets, problem: 'Each “from” value must be a whole number of 1 or more.' };
  }
  if (brackets.some((b) => !Number.isFinite(b.fee) || b.fee < 0)) {
    return { brackets, problem: 'Each bracket fee must be zero or more.' };
  }
  if (new Set(brackets.map((b) => b.minValue)).size !== brackets.length) {
    return { brackets, problem: 'Two brackets cannot start at the same value.' };
  }
  return { brackets, problem: null };
}

/** "Fee depends on" and its brackets, for creating and for editing a shipping rate. */
export function FeeBasisFields({
  idPrefix,
  value,
  busy,
  onChange,
}: {
  idPrefix: string;
  value: FeeFieldsValue;
  busy: boolean;
  onChange: (next: FeeFieldsValue) => void;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-black/8 p-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-basis`}>Fee depends on</Label>
        <Select
          value={value.feeBasis}
          onValueChange={(next) =>
            // The old minimums are in another unit: start again.
            onChange({ feeBasis: next as FeeBasis, brackets: [] })
          }
        >
          <SelectTrigger id={`${idPrefix}-basis`} className="h-11 w-full rounded-xl">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(BASIS_LABEL) as FeeBasis[]).map((basis) => (
              <SelectItem key={basis} value={basis}>
                {BASIS_LABEL[basis]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-black/55">
          The flat fee above is charged until an order reaches the first bracket.
        </p>
        {value.feeBasis === ShippingRateBracketBasis.WEIGHT_GRAMS ? (
          <p className="text-xs text-black/55">
            Every product in an order needs a weight. Orders with a product that has none cannot be
            quoted for this zone.
          </p>
        ) : null}
      </div>
      {value.feeBasis !== 'FLAT' ? (
        <div className="space-y-3">
          {value.brackets.map((row, index) => (
            <div key={index} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
              <div className="space-y-2">
                <Label htmlFor={`${idPrefix}-bracket-min-${index}`}>
                  From ({BASIS_UNIT[value.feeBasis]})
                </Label>
                <Input
                  id={`${idPrefix}-bracket-min-${index}`}
                  type="number"
                  min="1"
                  step="1"
                  value={row.minValue}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      brackets: value.brackets.map((r, i) =>
                        i === index ? { ...r, minValue: event.target.value } : r
                      ),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${idPrefix}-bracket-fee-${index}`}>Fee from here</Label>
                <Input
                  id={`${idPrefix}-bracket-fee-${index}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.fee}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      brackets: value.brackets.map((r, i) =>
                        i === index ? { ...r, fee: event.target.value } : r
                      ),
                    })
                  }
                />
              </div>
              <div className="flex items-end">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    onChange({ ...value, brackets: value.brackets.filter((_, i) => i !== index) })
                  }
                >
                  Remove
                  <span className="sr-only"> bracket {index + 1}</span>
                </Button>
              </div>
            </div>
          ))}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              onChange({ ...value, brackets: [...value.brackets, { minValue: '', fee: '' }] })
            }
          >
            Add bracket
          </Button>
        </div>
      ) : null}
    </div>
  );
}
