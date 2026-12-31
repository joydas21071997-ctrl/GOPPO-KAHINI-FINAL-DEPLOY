import { test, expect, loginWithLocalMock, registerWithLocalMock, E2E_ACCOUNTS } from './fixtures';

const SERIES_PATH = '/series/bn-zamindar-bari';
const STORY_ID = 'bn-zamindar-bari';
const UNLOCKED_TEXT =
  'আপনার ₹৯ টিকিটের মাধ্যমে সব পর্ব বিজ্ঞাপন-মুক্তভাবে উন্মুক্ত (সর্বোচ্চ ২ বার পূর্ণ শোনা)।';

test.describe('J. Story Unlock and Entitlement Persistence', () => {
  test('bug-free buyer sees unlocked entitlement and it persists after reload', async ({ page }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);

    // Server returns the stored entitlement.
    const token = await page.evaluate(() => localStorage.getItem('goppo_kahini_token'));
    const bootstrapRes = await page.request.get('/api/bootstrap', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(bootstrapRes.status()).toBe(200);
    const bootstrap = await bootstrapRes.json();
    expect(bootstrap.user.purchasedStoryIds).toContain(STORY_ID);
    expect(bootstrap.user.storyEntitlements[STORY_ID].remainingListens).toBe(2);

    await page.goto(SERIES_PATH);
    await expect(page.locator('main h1')).toHaveText('নিশুতিপুরের জমিদারবাড়ি');
    await expect(page.locator('main')).toContainText(UNLOCKED_TEXT);
    await expect(page.locator('main')).toContainText('পূর্ণ শোনা বাকি: 2/2');
    await expect(page.getByRole('button', { name: 'টিকিট কিনুন · ₹9' })).toHaveCount(0);

    // Session and entitlement survive a full page reload.
    await page.reload();
    await expect(page.locator('main h1')).toHaveText('নিশুতিপুরের জমিদারবাড়ি');
    await expect(page.locator('main')).toContainText(UNLOCKED_TEXT);
    await expect(page.locator('main')).toContainText('পূর্ণ শোনা বাকি: 2/2');
  });

  test('signed-out and non-buyer visitors see the locked purchase option', async ({ page }) => {
    await page.goto(SERIES_PATH);
    await expect(page.locator('main h1')).toHaveText('নিশুতিপুরের জমিদারবাড়ি');
    await expect(page.getByRole('button', { name: 'টিকিট কিনুন · ₹9' }).first()).toBeVisible();
    await expect(page.locator('main')).not.toContainText(UNLOCKED_TEXT);

    const email = `nonbuyer.e2e.${Date.now()}@example.test`;
    await registerWithLocalMock(page, email, 'E2E Non Buyer');
    await page.goto(SERIES_PATH);
    await expect(page.getByRole('button', { name: 'টিকিট কিনুন · ₹9' }).first()).toBeVisible();
    await expect(page.locator('main')).not.toContainText(UNLOCKED_TEXT);
  });
});
