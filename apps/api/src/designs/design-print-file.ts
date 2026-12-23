/**
 * Print files (TTW-384). One per face of a design: only the design, cropped to the print area,
 * on a transparent PNG. The bytes live in the PRIVATE bucket under a key made of their own
 * SHA-256, so an object never changes: a design edited after an order writes a new object and
 * the order keeps pointing at the old one by its hash.
 */
export const PRINT_FILE_CONTENT_TYPE = 'image/png';

/**
 * Largest file accepted, in bytes. The customer app asks for up to 3000 px on the long side,
 * which a photo can turn into well over 8 MB of PNG.
 */
export const PRINT_FILE_MAX_BYTES = 25 * 1024 * 1024;

/** Longest side accepted, in pixels (a 40 cm print at 300 dpi is about 4700). */
export const PRINT_FILE_MAX_SIDE = 6000;

/** A face key is the key of a product view: lowercase words, digits, `-` and `_`. */
export const PRINT_FILE_VIEW_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const SHA256_HEX = /^[0-9a-f]{64}$/;

export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX.test(value);
}

export function printFileKey(sha256: string): string {
  return `print-files/${sha256}.png`;
}
