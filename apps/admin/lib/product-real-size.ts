/**
 * TTW-374: the real-life height and width of a product. Admins type centimetres
 * (decimals allowed); the API stores whole millimetres.
 */

export function cmToMm(cm: number): number {
  return Math.round(cm * 10);
}

export function mmToCm(mm: number | null | undefined): string {
  return mm == null ? '' : String(mm / 10);
}

export type ParsedSize = { ok: true; mm: number | undefined } | { ok: false };

/** Empty means "not set". A dot or a comma is accepted as the decimal separator. */
export function parseSizeCm(raw: string): ParsedSize {
  const text = raw.trim().replace(',', '.');
  if (text === '') return { ok: true, mm: undefined };
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false };
  const mm = cmToMm(Number(text));
  return mm >= 1 ? { ok: true, mm } : { ok: false };
}
