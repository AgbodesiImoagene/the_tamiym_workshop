import path from 'node:path';
import { expect, type Browser, type Page, type Route } from '@playwright/test';
import { attachStrictPageGuards, authDir, test, urls } from '../fixtures/test';

/**
 * TTW-391: a real decision on the design and media queues. The e2e database holds no design or
 * media asset waiting for review, so the two admin lists and their PATCH routes are played by a
 * small in-memory queue; the screens, their permissions and the session are the real ones.
 */

type Status = 'PENDING' | 'FLAGGED' | 'APPROVED' | 'REJECTED';

interface Row {
  id: string;
  status: Status;
  notes: string | null;
}

interface Patch {
  id: string;
  body: { status: Status; notes?: string; reasonForOwner?: string };
}

const OWNER = { id: 'u-1', email: 'owner@example.com', firstName: 'Ada', lastName: 'Obi' };

function designJson(row: Row) {
  return {
    id: row.id,
    name: `Design ${row.id}`,
    thumbnailUrl: null,
    moderationStatus: row.status,
    moderationNotes: row.notes,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    shareToken: null,
    user: OWNER,
    product: null,
    designData: {},
    views: [],
  };
}

function mediaJson(row: Row) {
  return {
    id: row.id,
    status: 'READY',
    moderationStatus: row.status,
    moderationNotes: row.notes,
    originalMime: 'image/png',
    originalBytes: 2048,
    originalWidth: 100,
    originalHeight: 80,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    derivatives: [],
    designAssets: [{ id: 'da-1', owner: OWNER }],
    productImages: [],
  };
}

/** Serves `/admin/<kind>` lists, details and PATCH decisions from an in-memory queue. */
async function playQueue(
  page: Page,
  kind: 'designs' | 'media',
  rows: Row[],
  options: { failDecisions?: () => boolean } = {}
) {
  const patches: Patch[] = [];
  const toJson = kind === 'designs' ? designJson : mediaJson;

  await page.route(new RegExp(`/v1/admin/${kind}(/|\\?|$)`), async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const parts = url.pathname.split('/').filter(Boolean); // v1, admin, kind, [id, moderation]
    if (request.method() === 'PATCH') {
      if (options.failDecisions?.()) {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Moderation service is unavailable' }),
        });
      }
      const row = rows.find((r) => r.id === parts[3])!;
      const body = request.postDataJSON() as Patch['body'];
      patches.push({ id: row.id, body });
      row.status = body.status;
      row.notes = body.notes ?? null;
      return route.fulfill({ json: toJson(row) });
    }
    if (parts[3]) {
      return route.fulfill({ json: toJson(rows.find((r) => r.id === parts[3])!) });
    }
    const status = url.searchParams.get('status');
    const items = rows.filter((r) => !status || r.status === status);
    return route.fulfill({
      json: {
        items: items.map(toJson),
        total: items.length,
        page: 1,
        limit: Number(url.searchParams.get('limit') ?? 10),
        totalPages: 1,
      },
    });
  });
  return patches;
}

/**
 * An admin page for the tests that make the API fail on purpose: the browser logs one console
 * line for the 500, and only that line is allowed.
 */
async function withFailingDecisions(browser: Browser, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    baseURL: urls.admin,
    storageState: path.join(authDir, 'admin.json'),
  });
  try {
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) => message.text().includes('status of 500'),
    });
    await run(page);
    assertClean();
  } finally {
    await context.close();
  }
}

/** The error of a decision (Next.js also keeps an empty `alert` for route announcements). */
const decisionError = (page: Page) =>
  page.getByRole('alert').filter({ hasText: 'Moderation service is unavailable' });

test.describe('Admin design and media queues @comprehensive @admin', () => {
  test('approves a design from the list', async ({ adminPage }) => {
    const rows: Row[] = [{ id: 'd1', status: 'PENDING', notes: null }];
    const patches = await playQueue(adminPage, 'designs', rows);
    await adminPage.goto('/admin/moderation/designs');

    await expect(adminPage.getByText('Design d1')).toBeVisible();
    await adminPage.getByRole('button', { name: 'Approve' }).click();

    await expect(adminPage.getByText('Design d1')).toBeHidden();
    expect(patches).toEqual([{ id: 'd1', body: { status: 'APPROVED' } }]);
  });

  test('rejects a design from the list only with a reason', async ({ adminPage }) => {
    const rows: Row[] = [{ id: 'd1', status: 'PENDING', notes: null }];
    const patches = await playQueue(adminPage, 'designs', rows);
    await adminPage.goto('/admin/moderation/designs');

    await adminPage.getByRole('button', { name: 'Reject' }).click();
    expect(patches).toEqual([]); // the first click only asks
    const confirm = adminPage.getByRole('button', { name: /confirm rejection/i });
    await expect(confirm).toBeDisabled();

    // TTW-394: a design rejection needs the reason the owner reads; the notes stay optional.
    await adminPage.getByLabel(/reason sent to the owner/i).fill('Contains a protected logo');
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(adminPage.getByText('Design d1')).toBeHidden();
    expect(patches).toEqual([
      { id: 'd1', body: { status: 'REJECTED', reasonForOwner: 'Contains a protected logo' } },
    ]);
  });

  test('shows the error when a decision on the list fails, then succeeds on retry', async ({
    browser,
  }) => {
    await withFailingDecisions(browser, async (page) => {
      const rows: Row[] = [{ id: 'd1', status: 'PENDING', notes: null }];
      let failing = true;
      const patches = await playQueue(page, 'designs', rows, { failDecisions: () => failing });
      await page.goto('/admin/moderation/designs');

      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(decisionError(page)).toBeVisible();
      await expect(page.getByText('Design d1')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Approve' })).toBeEnabled();

      failing = false;
      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText('Design d1')).toBeHidden();
      expect(patches).toHaveLength(1);
    });
  });

  test('rejects a design from its detail page with a reason', async ({ adminPage }) => {
    const rows: Row[] = [{ id: 'd1', status: 'FLAGGED', notes: null }];
    const patches = await playQueue(adminPage, 'designs', rows);
    await adminPage.goto('/admin/moderation/designs/d1');

    await adminPage.getByRole('button', { name: 'Reject' }).click();
    await expect(adminPage.getByRole('button', { name: /confirm rejection/i })).toBeDisabled();
    await adminPage.getByLabel(/^Internal notes/i).fill('Repeat offender');
    await adminPage.getByLabel(/reason sent to the owner/i).fill('Offensive text');
    await adminPage.getByRole('button', { name: /confirm rejection/i }).click();

    await expect(adminPage.getByText(/design rejected/i)).toBeVisible();
    expect(patches).toEqual([
      {
        id: 'd1',
        body: { status: 'REJECTED', notes: 'Repeat offender', reasonForOwner: 'Offensive text' },
      },
    ]);
  });

  test('shows the error when a decision on the detail page fails', async ({ browser }) => {
    await withFailingDecisions(browser, async (page) => {
      await playQueue(page, 'designs', [{ id: 'd1', status: 'PENDING', notes: null }], {
        failDecisions: () => true,
      });
      await page.goto('/admin/moderation/designs/d1');

      await page.getByRole('button', { name: 'Approve' }).click();
      await expect(decisionError(page)).toBeVisible();
    });
  });

  test('approves and rejects a media asset, and shows an API error', async ({ browser }) => {
    await withFailingDecisions(browser, async (page) => {
      const rows: Row[] = [
        { id: 'm1', status: 'PENDING', notes: null },
        { id: 'm2', status: 'PENDING', notes: null },
      ];
      let failing = true;
      const patches = await playQueue(page, 'media', rows, { failDecisions: () => failing });
      await page.goto('/admin/moderation/media');

      const first = page.getByRole('button', { name: 'Approve' }).first();
      await first.click();
      await expect(decisionError(page)).toBeVisible();

      failing = false;
      await first.click();
      await expect.poll(() => patches.length).toBe(1);
      expect(patches[0]).toEqual({ id: 'm1', body: { status: 'APPROVED' } });

      // The approved asset leaves the pending list; only the second one is left to reject.
      await expect(page.getByRole('button', { name: 'Reject' })).toHaveCount(1);
      await page.getByRole('button', { name: 'Reject' }).click();
      await page.getByLabel(/rejection reason/i).fill('Blurry and unusable');
      await page.getByRole('button', { name: /confirm rejection/i }).click();
      await expect.poll(() => patches.length).toBe(2);
      expect(patches[1]).toEqual({
        id: 'm2',
        body: { status: 'REJECTED', notes: 'Blurry and unusable' },
      });
    });
  });

  test('the Designs and Media tabs show how many items wait for a decision', async ({
    adminPage,
  }) => {
    await playQueue(adminPage, 'designs', [
      { id: 'd1', status: 'PENDING', notes: null },
      { id: 'd2', status: 'FLAGGED', notes: null },
      { id: 'd3', status: 'APPROVED', notes: null },
    ]);
    await playQueue(adminPage, 'media', [{ id: 'm1', status: 'PENDING', notes: null }]);
    await adminPage.goto('/admin/moderation/designs');

    await expect(adminPage.getByTestId('queue-count-designs')).toHaveText('2');
    await expect(adminPage.getByTestId('queue-count-media')).toHaveText('1');
  });

  test('a row without a thumbnail does not call an outside image service', async ({
    adminPage,
  }) => {
    const outside: string[] = [];
    adminPage.on('request', (request) => {
      if (/placehold\.co/.test(request.url())) outside.push(request.url());
    });
    await playQueue(adminPage, 'designs', [{ id: 'd1', status: 'PENDING', notes: null }]);
    await adminPage.goto('/admin/moderation/designs');
    await expect(adminPage.getByText('Design d1')).toBeVisible();
    expect(outside).toEqual([]);
  });
});
