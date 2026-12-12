import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  AUDIT_JOURNAL_FAMILIES,
  changedFields,
  familyOfEvent,
  isJournalEvent,
} from './audit-journal';
import { REDACTED_VALUE, redactJson } from './audit-redaction';

/** Families deliberately kept out of the journal (TTW-334): personal or technical noise. */
const EXCLUDED_FAMILIES = ['auth', 'privacy', 'webhook', 'system', 'customer'];

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'generated' ? [] : sourceFiles(full);
    }
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [full]
      : [];
  });
}

describe('audit journal rules (TTW-334)', () => {
  it('has a decision (readable or excluded) for every event family written in the code', () => {
    const families = new Set<string>();
    for (const file of sourceFiles(path.join(__dirname, '..'))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(
        /eventName:\s*'([a-z][a-z_.-]*\.[a-z_.-]+)'/g,
      )) {
        families.add(familyOfEvent(match[1]));
      }
    }
    const decided = new Set<string>([
      ...AUDIT_JOURNAL_FAMILIES,
      ...EXCLUDED_FAMILIES,
    ]);
    expect([...families].filter((f) => !decided.has(f))).toEqual([]);
  });

  it('reads only the allowed families', () => {
    expect(isJournalEvent('catalog.variant_price.set')).toBe(true);
    expect(isJournalEvent('admin.role.updated')).toBe(true);
    expect(isJournalEvent('auth.login.succeeded')).toBe(false);
    expect(isJournalEvent('privacy.export.requested')).toBe(false);
    expect(isJournalEvent('webhook.refund.processed')).toBe(false);
    expect(isJournalEvent('OrderPlaced')).toBe(false);
    expect(isJournalEvent('')).toBe(false);
    // a family name is not an event name prefix by accident
    expect(isJournalEvent('administrator.something')).toBe(false);
  });

  it('lists the top-level fields that changed, sorted', () => {
    expect(
      changedFields(
        { amount: '1.00', currency: 'NGN', compareAt: null },
        { amount: '2.00', currency: 'NGN', compareAt: '3.00' },
      ),
    ).toEqual(['amount', 'compareAt']);
    expect(changedFields(null, { a: 1, b: 2 })).toEqual(['a', 'b']);
    expect(changedFields({ a: 1 }, null)).toEqual(['a']);
    expect(changedFields(null, null)).toEqual([]);
    expect(changedFields({ list: [1, 2] }, { list: [1, 2] })).toEqual([]);
  });

  it('masks secret-looking keys at any depth, in arrays too, and cuts very deep values', () => {
    const out = redactJson({
      ok: 'x',
      password: 'p',
      nested: [{ apiKey: 'k', fine: 1 }],
    }) as Record<string, unknown>;
    expect(out.password).toBe(REDACTED_VALUE);
    expect(out.ok).toBe('x');
    expect(JSON.stringify(out)).not.toContain('"k"');
    let deep: unknown = 'leaf';
    for (let i = 0; i < 10; i += 1) deep = { child: deep };
    expect(JSON.stringify(redactJson(deep))).toContain('[Truncated]');
    expect(redactJson(undefined)).toBeNull();
  });
});
