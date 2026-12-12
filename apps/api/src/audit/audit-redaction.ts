/**
 * Key-based redaction of audit JSON. Used when an entry is written (`AuditService`) and again when
 * it is read (TTW-334), so an entry stored by an older or careless caller cannot leak a secret
 * through the admin journal.
 */
export const REDACTED_VALUE = '[REDACTED]';

const REDACTED_KEY_PATTERNS = [
  /password/i,
  /token/i,
  /secret/i,
  /authorization/i,
  /cookie/i,
  /refresh/i,
  /signature/i,
  /accountnumber/i,
  /iban/i,
  /routingnumber/i,
  /bankaccount/i,
  /cardnumber/i,
  /cvv/i,
  /pin\b/i,
  /apikey/i,
  /privatekey/i,
];

export function shouldRedactKey(key: string): boolean {
  return REDACTED_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

const MAX_DEPTH = 6;

/** Secrets that can sit inside free text: bearer tokens, provider keys, long hex strings, `key=value`. */
const SECRET_TEXT_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]+/g,
  /\b[a-f0-9]{32,}\b/gi,
  /\b(?:password|passwd|token|secret|api[_-]?key|authorization)\s*[=:]\s*\S+/gi,
];

/** Masks secrets inside a free-text value (a note, a string in `before`/`after`). */
export function maskSecretText(text: string): string {
  return SECRET_TEXT_PATTERNS.reduce(
    (acc, pattern) => acc.replace(pattern, REDACTED_VALUE),
    text,
  );
}

/** Copy of a JSON value with every secret-looking key replaced by `[REDACTED]`. */
export function redactJson(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (depth > MAX_DEPTH) return '[Truncated]';
  if (Array.isArray(value)) return value.map((v) => redactJson(v, depth + 1));
  if (typeof value === 'object') {
    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>,
    )) {
      next[key] = shouldRedactKey(key)
        ? REDACTED_VALUE
        : redactJson(entry, depth + 1);
    }
    return next;
  }
  return typeof value === 'string' ? maskSecretText(value) : value;
}
