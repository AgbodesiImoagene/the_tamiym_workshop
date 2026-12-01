import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../fixtures/test';

/** TTW-294: the sidebar stays in view, and its text and current page can be read. */

const DESKTOP = { width: 1440, height: 900 };
const SHORT_DESKTOP = { width: 1440, height: 420 };
const STACKED = [
  { name: 'tablet-834', viewport: { width: 834, height: 1194 } },
  { name: 'mobile-393', viewport: { width: 393, height: 851 } },
];

/** WCAG AA: 4.5:1 for text, 3:1 for what shows a state (a background, a focus outline). */
const TEXT_CONTRAST = 4.5;
const STATE_CONTRAST = 3;

async function openSiteSettings(page: Page): Promise<Locator> {
  await page.goto('/admin/settings/site');
  await expect(page.getByRole('heading', { name: /Site settings/i }).first()).toBeVisible();
  return page.locator('aside');
}

async function scrollPageToEnd(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight))
    .toBeGreaterThan(0);
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  );
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}

type Colours = {
  /** Lowest text contrast inside the element, against what is painted behind each text. */
  lowestText: number;
  worstText: string;
  /** Contrast between the element's painted background and the sidebar's. */
  againstSidebar: number;
  background: string;
  outlineStyle: string;
  /** Contrast between the element's outline and the sidebar's background. */
  outlineAgainstSidebar: number;
};

/** Reads colours as they are painted: translucent layers are composited on a canvas. */
function readColours(target: Locator): Promise<Colours> {
  return target.evaluate(async (root) => {
    // Colours change over a CSS transition on hover and focus: measure the end state.
    await Promise.all(root.getAnimations({ subtree: true }).map((animation) => animation.finished));

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;

    const paint = (layers: string[]): number[] => {
      context.fillStyle = 'white';
      context.fillRect(0, 0, 1, 1);
      for (const layer of layers) {
        context.fillStyle = layer;
        context.fillRect(0, 0, 1, 1);
      }
      return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    const backgroundsOf = (element: Element): string[] => {
      const layers: string[] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        layers.unshift(getComputedStyle(node).backgroundColor);
      }
      return layers;
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (first: number[], second: number[]) => {
      const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return (high! + 0.05) / (low! + 0.05);
    };

    let lowestText = Number.POSITIVE_INFINITY;
    let worstText = '';
    for (const element of [root, ...root.querySelectorAll('*')]) {
      const text = Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim() ?? '')
        .join('');
      if (!text) continue;
      const layers = backgroundsOf(element);
      const contrast = ratio(paint(layers), paint([...layers, getComputedStyle(element).color]));
      if (contrast < lowestText) {
        lowestText = contrast;
        worstText = text;
      }
    }

    const sidebar = paint(backgroundsOf(root.closest('aside') ?? document.body));
    const style = getComputedStyle(root);
    return {
      lowestText,
      worstText,
      againstSidebar: ratio(paint(backgroundsOf(root)), sidebar),
      background: paint(backgroundsOf(root)).join(','),
      outlineStyle: style.outlineStyle,
      outlineAgainstSidebar: ratio(paint([...backgroundsOf(root), style.outlineColor]), sidebar),
    };
  });
}

async function expectReadable(target: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const { lowestText, worstText } = await readColours(target);
      return lowestText >= TEXT_CONTRAST ? 'readable' : `"${worstText}" ${lowestText.toFixed(2)}:1`;
    })
    .toBe('readable');
}

async function expectStandsOut(target: Locator): Promise<void> {
  await expect
    .poll(async () => (await readColours(target)).againstSidebar)
    .toBeGreaterThanOrEqual(STATE_CONTRAST);
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let press = 0; press < 40; press += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('The sidebar link was not reached with the Tab key.');
}

test.describe('Admin sidebar layout @comprehensive @admin', () => {
  test('stays in view while a long page scrolls', async ({ adminPage }) => {
    await adminPage.setViewportSize(DESKTOP);
    const sidebar = await openSiteSettings(adminPage);

    await scrollPageToEnd(adminPage);

    const box = await sidebar.boundingBox();
    expect(box?.y).toBe(0);
    expect(box?.height).toBe(DESKTOP.height);
    await expect(sidebar.getByRole('link', { name: /Overview/ })).toBeInViewport();
  });

  test('scrolls by itself to its last entry in a short window', async ({ adminPage }) => {
    await adminPage.setViewportSize(SHORT_DESKTOP);
    // From the first entry's page, so the sidebar starts at its top.
    await adminPage.goto('/admin');
    await expect(adminPage.getByRole('heading', { name: /Operations overview/i })).toBeVisible();
    const sidebar = adminPage.locator('aside');
    const lastEntry = sidebar.getByRole('link', { name: /Settings/ });
    await expect(lastEntry).not.toBeInViewport();

    await sidebar.hover();
    await adminPage.mouse.wheel(0, 5000);

    await expect(lastEntry).toBeInViewport({ ratio: 1 });
    expect(await adminPage.evaluate(() => window.scrollY)).toBe(0);
    expect((await sidebar.boundingBox())?.height).toBe(SHORT_DESKTOP.height);
  });

  test('shows no scrollbar while it can scroll', async ({ adminPage }) => {
    await adminPage.setViewportSize(SHORT_DESKTOP);
    const sidebar = await openSiteSettings(adminPage);

    expect(await sidebar.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
      true
    );
    await expect(sidebar).toHaveCSS('scrollbar-width', 'none');
  });

  test('opens with the entry of the current page in view', async ({ adminPage }) => {
    await adminPage.setViewportSize(SHORT_DESKTOP);
    const sidebar = await openSiteSettings(adminPage);

    await expect(sidebar.locator('a[aria-current="page"]')).toBeInViewport({ ratio: 1 });
    expect(await adminPage.evaluate(() => window.scrollY)).toBe(0);
  });

  test('every text can be read and the current page stands out', async ({ adminPage }) => {
    await adminPage.setViewportSize(DESKTOP);
    const sidebar = await openSiteSettings(adminPage);

    await expectReadable(sidebar);

    const current = sidebar.locator('a[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('href', '/admin/settings/site');
    await expectStandsOut(current);
    const other = sidebar.locator('a[href="/admin/orders"]');
    expect((await readColours(other)).againstSidebar).toBeLessThan(STATE_CONTRAST);
  });

  test('keeps text readable on hover', async ({ adminPage }) => {
    await adminPage.setViewportSize(DESKTOP);
    const sidebar = await openSiteSettings(adminPage);
    const current = sidebar.locator('a[href="/admin/settings/site"]');
    const other = sidebar.locator('a[href="/admin/orders"]');

    await current.hover();
    await expectReadable(current);
    await expectStandsOut(current);

    const atRest = (await readColours(other)).background;
    await other.hover();
    await expect.poll(async () => (await readColours(other)).background).not.toBe(atRest);
    await expectReadable(other);
    expect((await readColours(other)).againstSidebar).toBeLessThan(STATE_CONTRAST);
  });

  test('shows where keyboard focus is', async ({ adminPage }) => {
    await adminPage.setViewportSize(DESKTOP);
    const sidebar = await openSiteSettings(adminPage);

    for (const href of ['/admin/orders', '/admin/settings/site']) {
      const link = sidebar.locator(`a[href="${href}"]`);
      await adminPage.reload();
      await expect(link).toBeVisible();
      await tabTo(adminPage, link);

      await expectReadable(link);
      await expect.poll(async () => (await readColours(link)).outlineStyle).toBe('solid');
      await expect
        .poll(async () => (await readColours(link)).outlineAgainstSidebar)
        .toBeGreaterThanOrEqual(STATE_CONTRAST);
    }
  });

  for (const { name, viewport } of STACKED) {
    test(`stays stacked above the content @viewport:${name}`, async ({ adminPage }) => {
      await adminPage.setViewportSize(viewport);
      const sidebar = await openSiteSettings(adminPage);

      const sidebarBox = (await sidebar.boundingBox())!;
      const contentBox = (await adminPage.locator('main').boundingBox())!;
      expect(sidebarBox.width).toBe(viewport.width);
      expect(contentBox.y).toBeGreaterThanOrEqual(sidebarBox.y + sidebarBox.height);
      expect(await sidebar.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(
        0
      );
      await expectReadable(sidebar);

      await scrollPageToEnd(adminPage);
      await expect(sidebar.getByRole('link', { name: /Overview/ })).not.toBeInViewport();
    });
  }
});

/** The colour classes of the other links apply since TTW-294: none may become hard to read. */
test.describe('Admin links outside the sidebar @comprehensive @admin', () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.setViewportSize(DESKTOP);
  });

  test('button links and queue tabs can be read', async ({ adminPage }) => {
    await adminPage.goto('/admin/shipping/zones');
    await expectReadable(adminPage.getByRole('link', { name: 'Open zone' }).first());

    for (const [path, name] of [
      ['/admin/notifications', 'Failed notifications'],
      ['/admin/notifications/failed', 'Back to notification routes'],
    ] as const) {
      await adminPage.goto(path);
      const link = adminPage.getByRole('link', { name });
      await expectReadable(link);
      const atRest = (await readColours(link)).background;
      await link.hover();
      await expect.poll(async () => (await readColours(link)).background).not.toBe(atRest);
      await expectReadable(link);
    }

    await adminPage.goto('/admin/moderation/campaigns');
    const main = adminPage.locator('main');
    for (const name of ['Designs', 'Media']) {
      await expectReadable(main.getByRole('link', { name, exact: true }));
    }
  });

  test('text links on review pages can be read', async ({ adminPage }) => {
    const main = adminPage.locator('main');

    await adminPage.goto('/admin/moderation/designs');
    await main.locator('a[href^="/admin/moderation/designs/"]').first().click();
    await expectReadable(main.locator('a[href^="/admin/catalog/products/"]').first());

    await adminPage.goto('/admin/moderation/campaigns');
    await main.getByRole('link', { name: 'Open review' }).first().click();
    await expectReadable(main.getByRole('link', { name: /Review →/ }).first());
  });
});
