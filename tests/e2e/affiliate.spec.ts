import { test, expect, loginWithLocalMock, registerWithLocalMock, E2E_ACCOUNTS } from './fixtures';

test.describe('F. Affiliate Dashboard', () => {
  test('application UI submits a pending application and gates protected tabs', async ({
    page,
    consoleErrors,
  }) => {
    const email = `affiliate.new.${Date.now()}@example.test`;
    await registerWithLocalMock(page, email, 'E2E New Affiliate');

    await page.goto('/affiliate/register');
    await expect(page.locator('#aff-name')).toHaveValue('E2E New Affiliate');
    await expect(page.locator('#aff-email')).toHaveValue(email);

    await page.locator('#aff-name').fill('E2E New Affiliate');
    await page.locator('#aff-mobile').fill('9000000099');
    await page.locator('#aff-social').fill('https://example.test/demo-channel');
    await page.locator('main form input[type="checkbox"]').check();
    await page.getByRole('button', { name: 'আবেদন জমা দিন' }).click();

    await expect(
      page
        .getByText('Your Affiliate Application has been submitted and is under review.', {
          exact: true,
        })
        .first(),
    ).toBeVisible();
    await expect(page.locator('main')).toContainText('অপেক্ষমাণ');
    await expect(
      page.locator('main').getByText('আপনার আবেদনটি অনুমোদনের অপেক্ষায় রয়েছে'),
    ).toBeVisible();

    // Protected tab stays gated while pending.
    await page.goto('/affiliate/dashboard');
    await expect(
      page.locator('main').getByText('আপনার আবেদনটি অনুমোদনের অপেক্ষায় রয়েছে'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'অ্যাফিলিয়েট ড্যাশবোর্ড' })).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('pending application state renders for demo account', async ({ page }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.pending.email);
    await page.goto('/affiliate/status');

    await expect(page.locator('main')).toContainText(E2E_ACCOUNTS.pending.email);
    await expect(page.locator('main')).toContainText('অপেক্ষমাণ');
    await expect(
      page.locator('main').getByText('আপনার আবেদনটি অনুমোদনের অপেক্ষায় রয়েছে'),
    ).toBeVisible();
    await expect(page.locator('main')).not.toContainText('আমার স্টোরি লিংক (My Story Links)');
  });

  test('rejected application state renders rejection reason for demo account', async ({ page }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.rejected.email);
    await page.goto('/affiliate/status');

    await expect(page.locator('main')).toContainText(E2E_ACCOUNTS.rejected.email);
    await expect(page.locator('main')).toContainText('প্রত্যাখ্যাত');
    await expect(
      page.locator('main').getByText('আপনার আবেদনটি প্রত্যাখ্যাত হয়েছে'),
    ).toBeVisible();
    await expect(page.locator('main')).toContainText('Demo rejection reason for E2E');
  });

  test('approved dashboard, referral link, commission and withdrawal UI render', async ({
    page,
    consoleErrors,
  }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.approved.email);
    await page.goto('/affiliate/dashboard');

    await expect(page.getByRole('heading', { name: 'অ্যাফিলিয়েট ড্যাশবোর্ড' })).toBeVisible();
    await expect(page.locator('main')).toContainText(E2E_ACCOUNTS.approved.affiliateId);
    await expect(page.locator('main')).toContainText('মোট ক্লিক');
    await expect(page.locator('main')).toContainText('উত্তোলনযোগ্য আয়');
    await expect(page.locator('main')).toContainText('মোট আজীবন আয়');

    // Referral link display.
    await page.getByRole('button', { name: 'আমার স্টোরি লিংক তৈরি করুন' }).click();
    await expect(page).toHaveURL(/\/affiliate\/links$/);
    await expect(page.getByRole('heading', { name: 'আমার স্টোরি লিংক (My Story Links)' })).toBeVisible();
    await expect(page.locator('main')).toContainText(
      `https://goppokahini.in/r/${E2E_ACCOUNTS.approved.shortCode}`,
    );
    await expect(page.getByRole('button', { name: 'কপি করুন' }).first()).toBeVisible();

    // Commission UI.
    await page.getByRole('button', { name: 'কমিশন ইতিহাস' }).click();
    await expect(page.getByRole('heading', { name: 'কমিশন ইতিহাস' })).toBeVisible();
    await expect(page.locator('main')).toContainText('নিশুতিপুরের জমিদারবাড়ি');
    await expect(page.locator('main')).toContainText('150');
    await expect(page.locator('main')).toContainText('15%');

    // Withdrawal UI.
    await page.getByRole('button', { name: 'উত্তোলন', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'উত্তোলন ব্যবস্থাপনা' })).toBeVisible();
    await expect(page.locator('main')).toContainText('উত্তোলনযোগ্য ব্যালেন্স');
    await expect(page.locator('main')).toContainText('₹100');
    await expect(page.locator('main')).toContainText(
      'Please add your payment details before submitting a withdrawal request.',
    );
    await expect(page.locator('main')).toContainText('রিকোয়েস্ট ID');
    await expect(page.locator('main')).toContainText('affwd_e2e_1');
    await expect(page.getByRole('button', { name: 'উত্তোলন অনুরোধ জমা দিন' })).toBeDisabled();

    expect(consoleErrors).toEqual([]);
  });
});
