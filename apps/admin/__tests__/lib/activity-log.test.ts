/** TTW-334: what the activity journal screen shows, built from the API entries. */
import {
  ACTIVITY_FAMILIES,
  buildActivityQuery,
  changeRows,
  dateRangeToIso,
  describeActor,
  describeObject,
  eventLabel,
  formatValue,
  type ActivityEntry,
} from '@/lib/activity-log';

const entry = (over: Partial<ActivityEntry> = {}): ActivityEntry => ({
  id: 'e1',
  occurredAt: '2026-12-12T10:00:00.000Z',
  eventName: 'catalog.variant_price.update',
  family: 'catalog',
  action: 'UPDATE',
  outcome: 'SUCCESS',
  source: 'ADMIN_API',
  actor: { id: 'u1', displayName: 'Amina Bello', role: 'ADMIN' },
  entityType: 'VariantPrice',
  entityId: 'vp_123456789',
  targetType: 'ProductVariant',
  targetId: 'v1',
  before: { amount: '1000.00', currency: 'NGN' },
  after: { amount: '900.00', currency: 'NGN' },
  metadata: null,
  changedFields: ['amount'],
  note: null,
  requestId: 'r1',
  truncated: false,
  ...over,
});

describe('eventLabel', () => {
  it('uses a plain sentence for known events', () => {
    expect(eventLabel('catalog.variant_price.update')).toBe('Variant price changed');
    expect(eventLabel('admin.role.created')).toBe('Role created');
  });

  it('turns an unknown event into readable words, never a raw code', () => {
    expect(eventLabel('shipping.zone.updated')).toBe('Shipping zone updated');
    expect(eventLabel('shipping.rule.deleted')).toBe('Shipping rule deleted');
    expect(eventLabel('weird')).toBe('Weird');
  });
});

describe('describeObject', () => {
  it('names the object in words and shortens its id', () => {
    expect(describeObject('VariantPrice', 'vp_123456789')).toEqual({
      type: 'Variant price',
      shortId: 'vp_12345…',
    });
    expect(describeObject('Discount', 'abc')).toEqual({ type: 'Discount', shortId: 'abc' });
  });
});

describe('describeActor', () => {
  it('shows the name, or says why there is none', () => {
    expect(describeActor(entry())).toBe('Amina Bello');
    expect(describeActor(entry({ actor: null, source: 'ADMIN_API' }))).toBe('Deleted account');
    expect(describeActor(entry({ actor: null, source: 'SYSTEM' }))).toBe('System');
    expect(describeActor(entry({ actor: null, source: 'CRON' }))).toBe('System');
  });
});

describe('changeRows', () => {
  it('lists changed fields with before and after', () => {
    expect(changeRows(entry())).toEqual([{ field: 'amount', before: '1000.00', after: '900.00' }]);
  });

  it('shows "none" for a side that did not exist (creation, deletion)', () => {
    const created = changeRows(
      entry({ before: null, after: { amount: '5.00' }, changedFields: ['amount'] })
    );
    expect(created).toEqual([{ field: 'amount', before: 'None', after: '5.00' }]);
  });

  it('falls back to every field when the API listed none', () => {
    const rows = changeRows(entry({ changedFields: [], before: { a: 1 }, after: { a: 1, b: 2 } }));
    expect(rows.map((r) => r.field)).toEqual(['a', 'b']);
  });

  it('says a side is too large instead of showing "None"', () => {
    const rows = changeRows(
      entry({ before: '[Too large to show]', after: '[Too large to show]', truncated: true })
    );
    expect(rows).toEqual([
      { field: 'amount', before: 'Too large to show', after: 'Too large to show' },
    ]);
  });

  it('is empty when there is nothing to compare', () => {
    expect(changeRows(entry({ before: null, after: null, changedFields: [] }))).toEqual([]);
  });
});

describe('formatValue', () => {
  it('prints scalars plainly and objects as compact JSON', () => {
    expect(formatValue(null)).toBe('None');
    expect(formatValue(undefined)).toBe('None');
    expect(formatValue(true)).toBe('Yes');
    expect(formatValue(false)).toBe('No');
    expect(formatValue(12)).toBe('12');
    expect(formatValue('x')).toBe('x');
    expect(formatValue('')).toBe('Empty');
    expect(formatValue(['a', 'b'])).toBe('["a","b"]');
  });
});

describe('dateRangeToIso', () => {
  it('turns two dates into an inclusive start and an exclusive end', () => {
    const range = dateRangeToIso('2026-12-01', '2026-12-02');
    expect(new Date(range.from!).getTime()).toBeLessThan(new Date(range.to!).getTime());
    expect(new Date(range.to!).getTime() - new Date(range.from!).getTime()).toBeGreaterThanOrEqual(
      23 * 3600 * 1000
    );
  });

  it('leaves out an empty side', () => {
    expect(dateRangeToIso('', '')).toEqual({});
  });
});

describe('buildActivityQuery', () => {
  it('keeps only filled filters and adds the cursor', () => {
    expect(buildActivityQuery({ family: 'catalog', entityId: '', actorUserId: 'u1' }, 'c1')).toBe(
      '?family=catalog&actorUserId=u1&cursor=c1&limit=25'
    );
    expect(buildActivityQuery({})).toBe('?limit=25');
  });

  it('encodes values', () => {
    expect(buildActivityQuery({ entityId: 'a b&c' })).toContain('entityId=a%20b%26c');
  });
});

describe('ACTIVITY_FAMILIES', () => {
  it('offers the readable families the API allows, each with a label', () => {
    expect(ACTIVITY_FAMILIES.map((f) => f.value)).toEqual([
      'admin',
      'catalog',
      'shipping',
      'discount',
      'inventory',
      'campaign',
      'organizer',
      'notification',
      'refund',
    ]);
    expect(ACTIVITY_FAMILIES.every((f) => f.label.length > 0)).toBe(true);
  });
});
