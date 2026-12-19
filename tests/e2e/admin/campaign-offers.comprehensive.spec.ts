import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { createAdminApi } from '../fixtures/admin-api';
import { E2E_CAMPAIGN_SLUG_LIFECYCLE, E2E_CAMPAIGN_SLUG_REVIEW } from '../fixtures/seed-data';

/**
 * TTW-359: the admin campaign page shows each offer with its images, links, price and status, and
 * puts the facts an admin decides on (dates, story, readiness) where they can be read.
 * Depends on seed data that only exists on a freshly seeded database (`seed:e2e` is not idempotent):
 * the lifecycle campaign (TTW-141), its design 'Lifecycle Drive Artwork', its story and description
 * texts and a 7,500 NGN price.
 */
test.describe('Admin campaign page: offers and key facts @comprehensive @admin', () => {
  test('shows the offers with images, links and price, and the key facts (TTW-359)', async ({
    adminPage,
  }) => {
    const admin = await createAdminApi();
    const response = await admin.get(`admin/campaigns?q=${E2E_CAMPAIGN_SLUG_LIFECYCLE}&limit=50`);
    const { items } = (await response.json()) as { items: Array<{ id: string; slug: string }> };
    await admin.dispose();
    const campaign = items.find((entry) => entry.slug === E2E_CAMPAIGN_SLUG_LIFECYCLE);
    expect(campaign, 'the seeded lifecycle campaign').toBeTruthy();

    await adminPage.goto(`/admin/campaigns/${campaign!.id}`);

    // The offers come right after the summary, one card per offer.
    const offers = adminPage.getByRole('region', { name: 'Offers' });
    await expect(offers).toBeVisible();
    const offer = offers.getByTestId('campaign-offer').first();
    await expect(offer).toBeVisible();

    // Links reach the product page and the design review page.
    await expect(offer.getByRole('link', { name: /classic tee/i })).toHaveAttribute(
      'href',
      /\/admin\/catalog\/products\/.+/
    );
    await expect(offer.getByRole('link', { name: 'Lifecycle Drive Artwork' })).toHaveAttribute(
      'href',
      /\/admin\/moderation\/designs\/.+/
    );

    // Price and design status are visible.
    await expect(offer).toContainText(/7,500/);
    await expect(offer).toContainText(/approved/i);

    // The design image opens larger and closes with Escape.
    await offer
      .getByRole('button', { name: 'Enlarge design image: Lifecycle Drive Artwork' })
      .click();
    const dialog = adminPage.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img', { name: 'Lifecycle Drive Artwork' })).toBeVisible();
    await adminPage.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // The seeded tee has no THUMBNAIL image, and the customer catalogue spec relies on that
    // (TTW-280), so the card says so instead of leaving a blank. The next test covers a picture.
    await expect(offer.getByText('No product image')).toBeVisible();

    // Key facts are shown, and the placeholder sentence is gone.
    await expect(
      adminPage.getByText('A live campaign that passes every readiness check.')
    ).toBeVisible();
    await expect(
      adminPage.getByText('Campaign the end, extend and resume journeys act on.')
    ).toBeVisible();
    await expect(adminPage.getByRole('region', { name: 'Readiness' })).toBeVisible();
    await expect(
      adminPage.getByText(/Last updated context comes from the list endpoint/)
    ).toHaveCount(0);
  });

  test('shows a product picture, and the flagged design, on a campaign in review (TTW-359)', async ({
    adminPage,
  }) => {
    const admin = await createAdminApi();
    const response = await admin.get(`admin/campaigns?q=${E2E_CAMPAIGN_SLUG_REVIEW}&limit=50`);
    const { items } = (await response.json()) as { items: Array<{ id: string; slug: string }> };
    await admin.dispose();
    const campaign = items.find((entry) => entry.slug === E2E_CAMPAIGN_SLUG_REVIEW);
    expect(campaign, 'the seeded campaign in review').toBeTruthy();

    await adminPage.goto(`/admin/campaigns/${campaign!.id}`);
    const offer = adminPage
      .getByRole('region', { name: 'Offers' })
      .getByTestId('campaign-offer')
      .first();
    await expect(offer.getByRole('link', { name: 'Campus Hoodie' })).toHaveAttribute(
      'href',
      /\/admin\/catalog\/products\/.+/
    );
    await expect(offer).toContainText(/13,500/);
    await expect(offer).toContainText(/flagged/i);

    // The product picture (a THUMBNAIL role image, served as a `data:` URI in the seed) loads and
    // opens larger; Escape closes it.
    const productImage = offer.getByRole('button', {
      name: 'Enlarge product image: Campus Hoodie',
    });
    await expect(productImage.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    await expect(productImage.locator('img')).toHaveJSProperty('complete', true);
    await productImage.click();
    const dialog = adminPage.getByRole('dialog');
    await expect(dialog.getByRole('img', { name: 'Photo of Campus Hoodie' })).toBeVisible();
    await adminPage.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // Not ready to go live: the readiness panel lists why.
    const readiness = adminPage.getByRole('region', { name: 'Readiness' });
    await expect(readiness).toContainText('Not ready');
  });
});
