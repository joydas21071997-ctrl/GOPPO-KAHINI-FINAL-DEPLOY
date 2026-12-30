import { test, expect, expectNoHorizontalOverflow } from './fixtures';

test.describe('A. Homepage', () => {
  test('loads, renders story cards, navigates, and has no major console errors', async ({
    page,
    consoleErrors,
    externalRequests,
  }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    await expect(page).toHaveTitle(/Goppo Kahini/);
    await expect(page.locator('main h1').first()).toHaveText('নিশুতিপুরের জমিদারবাড়ি');

    const storyLinks = page.locator(
      'main a[href^="/story/"], main a[href^="/series/"], main a[href^="/video/"]',
    );
    await expect(storyLinks.first()).toBeVisible();
    expect(await storyLinks.count()).toBeGreaterThan(5);

    // Header navigation works.
    const nav = page.getByRole('navigation');
    await nav.getByRole('link', { name: 'সব গল্প' }).click();
    await expect(page).toHaveURL(/\/stories$/);
    await expect(storyLinks.first()).toBeVisible();

    await nav.getByRole('link', { name: 'হোম' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('main h1').first()).toHaveText('নিশুতিপুরের জমিদারবাড়ি');

    await expectNoHorizontalOverflow(page);

    expect(consoleErrors).toEqual([]);
    // Safety check: no Firebase, payment or notification service was contacted.
    const forbidden = externalRequests.filter((url) =>
      /firebase|googleapis\.com\/(v1|identitytoolkit)|cashfree|razorpay|fcm\.googleapis/i.test(url),
    );
    expect(forbidden).toEqual([]);
  });

  test('renders story cards with titles and artwork', async ({ page }) => {
    await page.goto('/');
    const firstCardLink = page
      .locator('main a[href^="/series/"], main a[href^="/story/"], main a[href^="/video/"]')
      .first();
    await expect(firstCardLink).toBeVisible();
    const href = await firstCardLink.getAttribute('href');
    expect(href).toMatch(/\/(story|series|video)\//);
    await expect(page.locator('main img').first()).toBeVisible();
  });
});
