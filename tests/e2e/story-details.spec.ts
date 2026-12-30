import { test, expect } from './fixtures';

test.describe('B. Story Details', () => {
  test('opens a story page with title, description, artwork, trailer and episode info', async ({
    page,
    consoleErrors,
  }) => {
    const response = await page.goto('/story/bn-bhanga-mandir');
    expect(response?.status()).toBe(200);

    await expect(page.locator('main h1')).toHaveText('ভাঙা মন্দিরের প্রদীপ');
    await expect(page.getByRole('heading', { name: 'কাহিনী সংক্ষেপ' })).toBeVisible();
    await expect(page.locator('main')).toContainText('পদ্মপুকুরের পাড়ে');

    // Cover artwork is rendered with the story title as alt text.
    const cover = page.locator('main img[alt="ভাঙা মন্দিরের প্রদীপ"]');
    await expect(cover.first()).toBeVisible();

    // Free trailer and episode listing render.
    await expect(page.getByRole('button', { name: 'ফ্রি প্রিভিউ শুনুন' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'পর্বসমূহ' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'পূর্ণাঙ্গ গল্প: মন্দিরের নিভে যাওয়া শিখা' }),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('series page lists all episodes and shows episode metadata', async ({ page }) => {
    await page.goto('/series/bn-zamindar-bari');
    await expect(page.locator('main h1')).toHaveText('নিশুতিপুরের জমিদারবাড়ি');

    const episodeLinks = page.locator('main a[href^="/episode/"]');
    await expect(episodeLinks).toHaveCount(4);
    await expect(episodeLinks.nth(0)).toHaveText('পর্ব ১: ভাঙ্গা দেউড়ির লণ্ঠন');
    await expect(episodeLinks.nth(1)).toHaveText('পর্ব ২: নাচঘরের পুরনো ঘড়ি');
    await expect(episodeLinks.nth(2)).toHaveText('পর্ব ৩: পাতালঘরের চাবি');
    await expect(episodeLinks.nth(3)).toHaveText('পর্ব ৪: অমাবস্যার শেষ প্রহর');

    await expect(page.getByRole('heading', { name: 'পর্বসমূহ' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'কাহিনী সংক্ষেপ' })).toBeVisible();
    await expect(page.locator('main img[alt="নিশুতিপুরের জমিদারবাড়ি"]').first()).toBeVisible();
  });

  test('in-page back button and browser back navigation work', async ({ page }) => {
    await page.goto('/');
    const seriesCard = page
      .locator('main a[href="/series/bn-zamindar-bari"]')
      .first();
    await expect(seriesCard).toBeVisible();
    await seriesCard.click();
    await expect(page).toHaveURL(/\/series\/bn-zamindar-bari$/);
    await expect(page.locator('main h1')).toHaveText('নিশুতিপুরের জমিদারবাড়ি');

    // In-page back button.
    await page.getByRole('button', { name: 'ফিরে যান' }).click();
    await expect(page).toHaveURL(/\/$/);

    // Browser back button after navigating into a story.
    await seriesCard.click();
    await expect(page).toHaveURL(/\/series\/bn-zamindar-bari$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('main h1').first()).toHaveText('নিশুতিপুরের জমিদারবাড়ি');
  });

  test('episode detail page opens from the story episode list', async ({ page }) => {
    await page.goto('/series/bn-zamindar-bari');
    await page.getByRole('link', { name: 'পর্ব ১: ভাঙ্গা দেউড়ির লণ্ঠন' }).click();
    await expect(page).toHaveURL(/\/episode\/bn-zb-ep1$/);
    await expect(page.locator('main')).toContainText('পর্ব ১: ভাঙ্গা দেউড়ির লণ্ঠন');
    await expect(page.locator('main')).toContainText('নিশুতিপুরের জমিদারবাড়ি');
  });
});
