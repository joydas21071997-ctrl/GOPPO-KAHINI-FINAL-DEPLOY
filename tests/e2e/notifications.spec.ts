import { test, expect, registerWithLocalMock } from './fixtures';

test.describe('I. Notifications', () => {
  test('permission prompt can be denied and the choice persists', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        value: {
          permission: 'default',
          requestPermission: async () => 'denied',
        },
      });
    });

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'নতুন গল্পের আপডেট পেতে চান?' }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'না, বন্ধ রাখুন' }).click();

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('goppo_notif_user_choice')))
      .toBe('denied');
    await expect(
      page.getByRole('heading', { name: 'নতুন গল্পের আপডেট পেতে চান?' }),
    ).toHaveCount(0);

    await page.reload();
    await page.waitForTimeout(2_000);
    await expect(
      page.getByRole('heading', { name: 'নতুন গল্পের আপডেট পেতে চান?' }),
    ).toHaveCount(0);
  });

  test('token subscription, duplicate registration and unsubscribe work with local auth', async ({
    page,
  }) => {
    const email = `notify.e2e.${Date.now()}@example.test`;
    await registerWithLocalMock(page, email, 'E2E Notify Listener');
    const token = await page.evaluate(() => localStorage.getItem('goppo_kahini_token'));
    expect(token).toBeTruthy();
    const authHeaders = { Authorization: `Bearer ${token}` };
    const fcmToken = `valid_e2e_fcm_token_${Date.now()}_abcdef`;

    // Registration requires authentication.
    const noAuth = await page.request.post('/api/notifications/token', {
      data: { token: fcmToken, platform: 'web', language: 'bn' },
    });
    expect(noAuth.status()).toBe(401);

    // Invalid token is rejected.
    const badToken = await page.request.post('/api/notifications/token', {
      headers: authHeaders,
      data: { token: 'short', platform: 'web', language: 'bn' },
    });
    expect(badToken.status()).toBe(400);

    // First registration succeeds and returns a stable server token id.
    const first = await page.request.post('/api/notifications/token', {
      headers: authHeaders,
      data: { token: fcmToken, platform: 'web', language: 'bn' },
    });
    expect(first.status()).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.ok).toBe(true);
    expect(firstBody.tokenId).toMatch(/^fcm_/);

    // Duplicate registration is accepted with the same token id.
    const duplicate = await page.request.post('/api/notifications/token', {
      headers: authHeaders,
      data: { token: fcmToken, platform: 'web', language: 'bn' },
    });
    expect(duplicate.status()).toBe(200);
    const duplicateBody = await duplicate.json();
    expect(duplicateBody.tokenId).toBe(firstBody.tokenId);

    // Listener cannot read admin token inventory.
    const adminList = await page.request.get('/api/admin/notifications/tokens', {
      headers: authHeaders,
    });
    expect(adminList.status()).toBe(403);

    // Listener cannot send notifications.
    const adminSend = await page.request.post('/api/admin/notifications/send', {
      headers: authHeaders,
      data: { title: 'E2E', body: 'Should be blocked' },
    });
    expect(adminSend.status()).toBe(403);

    // Unsubscribe succeeds and is idempotent.
    const unsubscribe = await page.request.delete('/api/notifications/token', {
      headers: authHeaders,
      data: { token: fcmToken },
    });
    expect(unsubscribe.status()).toBe(200);
    expect(await unsubscribe.json()).toEqual({ ok: true });

    const unsubscribeAgain = await page.request.delete('/api/notifications/token', {
      headers: authHeaders,
      data: { token: fcmToken },
    });
    expect(unsubscribeAgain.status()).toBe(200);
  });
});
