import { test, expect, registerWithLocalMock, logout, loginWithLocalMock } from './fixtures';

test.describe('C. Authentication', () => {
  test('protected routes gate content for signed-out visitors', async ({ page }) => {
    await page.goto('/library');
    await expect(page.locator('main h1')).toHaveText('আমার লাইব্রেরি, ক্রয় ও প্রোফাইল');
    await expect(page.locator('main')).toContainText(
      'বিনামূল্যে অ্যাকাউন্ট খুলুন · কোনো পেমেন্ট বা কার্ড লাগবে না',
    );
    await expect(page.locator('main')).toContainText('Goppo Kahini-তে ফ্রি লগইন করুন');
    await expect(page.locator('main form input[type="email"]')).toHaveCount(0);

    await page.goto('/account');
    await expect(page.locator('main form input[type="email"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'ফ্রি লগইন করুন' })).toBeVisible();

    await page.goto('/admin');
    await expect(page.locator('main h1')).toHaveText('Goppo Kahini · সুরক্ষিত স্টুডিও লগইন');
    await expect(page.locator('main')).not.toContainText('অ্যাডমিন স্টুডিও');

    await page.goto('/affiliate/dashboard');
    await expect(page.locator('main h1')).toHaveText('Goppo Kahini অ্যাফিলিয়েট প্রোগ্রাম');
    await expect(page.locator('main h2', { hasText: 'অ্যাফিলিয়েট ড্যাশবোর্ড' })).toHaveCount(0);
  });

  test('registration UI, logout UI and login UI work with local mock auth', async ({
    page,
    consoleErrors,
  }) => {
    const email = `listener.e2e.${Date.now()}@example.test`;
    const name = 'E2E Listener';

    await page.goto('/account');
    const form = page.locator('main form').first();
    await expect(form.getByRole('button', { name: 'লগইন', exact: true })).toBeVisible();
    await form.getByRole('button', { name: 'ফ্রি রেজিস্ট্রেশন', exact: true }).click();

    // Registration UI shows name, email, terms and the register button.
    await expect(form.locator('input[type="text"]')).toBeVisible();
    await expect(form.locator('input[type="email"]')).toBeVisible();
    await expect(form.locator('input[type="checkbox"]').first()).toBeVisible();
    await expect(form.locator('button[type="submit"]')).toHaveText('ফ্রি অ্যাকাউন্ট তৈরি করুন');

    await form.locator('input[type="text"]').fill(name);
    await form.locator('input[type="email"]').fill(email);
    await form.locator('input[type="checkbox"]').first().check();
    await form.locator('button[type="submit"]').click();

    // Session is created locally (mock auth token, not a Firebase JWT).
    await expect(page.locator('header').getByText(name).first()).toBeVisible();
    await expect(page.locator('main h1')).toHaveText('আমার লাইব্রেরি, ক্রয় ও প্রোফাইল');
    const token = await page.evaluate(() => localStorage.getItem('goppo_kahini_token'));
    expect(token).toBeTruthy();
    expect(String(token).split('.').length).not.toBe(3);

    // Logout UI.
    await logout(page);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('goppo_kahini_token')))
      .toBeNull();
    await page.goto('/account');
    await expect(page.locator('main form input[type="email"]')).toBeVisible();

    // Login UI with the same mock account.
    await loginWithLocalMock(page, email);
    await expect(page.locator('header').getByText(name).first()).toBeVisible();
    await expect(page.locator('main h1')).toHaveText('আমার লাইব্রেরি, ক্রয় ও প্রোফাইল');

    // Session persists across a full page reload.
    await page.reload();
    await expect(page.locator('header').getByText(name).first()).toBeVisible();
    await expect(page.locator('main h1')).toHaveText('আমার লাইব্রেরি, ক্রয় ও প্রোফাইল');

    await logout(page);
    expect(consoleErrors).toEqual([]);
  });

  test('registration requires terms acceptance', async ({ page }) => {
    await page.goto('/account');
    const form = page.locator('main form').first();
    await form.getByRole('button', { name: 'ফ্রি রেজিস্ট্রেশন', exact: true }).click();
    await form.locator('input[type="text"]').fill('E2E No Terms');
    await form.locator('input[type="email"]').fill(`noterms.${Date.now()}@example.test`);

    const terms = form.locator('input[type="checkbox"]').first();
    expect(await terms.evaluate((el) => (el as HTMLInputElement).required)).toBe(true);

    // Native validation blocks submission without terms acceptance.
    await form.locator('button[type="submit"]').click();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('goppo_kahini_token')))
      .toBeNull();
    await expect(form.locator('input[type="text"]')).toBeVisible();

    // Programmatic submit reaches the handler and shows the validation message.
    await form.evaluate((el) =>
      el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
    await expect(form).toContainText(
      'রেজিস্ট্রেশন সম্পন্ন করতে ব্যবহারের শর্তাবলীতে (Terms & Conditions) সম্মতি দিন।',
    );
  });

  test('helper: registerWithLocalMock creates a session', async ({ page }) => {
    const email = `helper.e2e.${Date.now()}@example.test`;
    await registerWithLocalMock(page, email, 'Helper Listener');
    await expect(page.locator('header').getByText('Helper Listener').first()).toBeVisible();
  });
});
