import type { Page, Route } from '@playwright/test';
import { test, expect, loginWithLocalMock, E2E_ACCOUNTS } from './fixtures';

const STORY_PATH = '/story/bn-bhanga-mandir';
const STORY_ID = 'bn-bhanga-mandir';
const STORY_TITLE = 'ভাঙা মন্দিরের প্রদীপ';

function baseOrder(overrides: Record<string, unknown> = {}) {
  return {
    orderId: 'GK-E2E-ORDER-1',
    userId: E2E_ACCOUNTS.buyer.userId,
    itemType: 'story_ticket',
    storyId: STORY_ID,
    itemTitle: STORY_TITLE,
    language: 'bn',
    amountInr: 9,
    paymentMethod: 'upi',
    status: 'PENDING',
    gatewayProvider: 'sandbox',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

interface MockPaymentOptions {
  create?: (route: Route) => Promise<void>;
  verify?: (route: Route, orderId: string, callIndex: number) => Promise<void>;
}

async function mockPaymentApi(page: Page, options: MockPaymentOptions) {
  const calls = { create: 0, verify: 0 };
  await page.route('**/api/orders**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/orders' && route.request().method() === 'POST') {
      calls.create += 1;
      if (options.create) {
        await options.create(route);
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          order: baseOrder(),
          liveGatewayConnected: false,
          sandboxModeEnabled: false,
          gatewayProvider: 'sandbox',
        }),
      });
      return;
    }
    const verifyMatch = path.match(/^\/api\/orders\/([^/]+)\/verify$/);
    if (verifyMatch && route.request().method() === 'POST') {
      calls.verify += 1;
      if (options.verify) {
        await options.verify(route, verifyMatch[1], calls.verify);
        return;
      }
      await route.continue();
      return;
    }
    await route.continue();
  });
  return calls;
}

async function openCheckout(page: Page) {
  await page.goto(STORY_PATH, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'টিকিট কিনুন · ₹9' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('E. Payment UI (mocked only)', () => {
  test('checkout initiation UI opens, and unauthenticated visitors are sent to login', async ({
    page,
  }) => {
    const dialog = await openCheckout(page);
    await expect(dialog.getByRole('heading', { name: 'প্রিমিয়াম টিকিট চেকআউট' })).toBeVisible();
    await expect(dialog).toContainText('টিকিট মূল্য');
    await expect(dialog).toContainText('₹9');
    await expect(dialog).toContainText(
      'আপনার কেনা প্রিমিয়াম টিকিট অ্যাকাউন্টে সংরক্ষিত রাখতে প্রথমে ফ্রি লগইন বা রেজিস্ট্রেশন করুন।',
    );
    const goLogin = dialog.getByRole('button', { name: 'ফ্রি লগইন / রেজিস্ট্রেশন করুন' });
    await expect(goLogin).toBeVisible();
    await goLogin.click();

    await expect(page).toHaveURL(/\/account$/);
    await expect(page.locator('main form input[type="email"]')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('authenticated checkout shows payment methods and a pending verification state', async ({
    page,
    externalRequests,
  }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);
    const calls = await mockPaymentApi(page, {
      verify: async (route, _orderId, callIndex) => {
        if (callIndex === 1) await new Promise((resolve) => setTimeout(resolve, 700));
        await route.fulfill({
          status: 402,
          contentType: 'application/json',
          body: JSON.stringify({
            verified: false,
            reason: 'PAYMENT_NOT_COMPLETED',
            order: baseOrder(),
            orders: [baseOrder()],
            error: 'E2E mocked pending payment',
          }),
        });
      },
    });

    const dialog = await openCheckout(page);
    await expect(dialog.getByRole('heading', { name: 'প্রিমিয়াম টিকিট চেকআউট' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /UPI/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'ডেবিট বা ক্রেডিট কার্ড' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'নেটব্যাংকিং' })).toBeVisible();

    await dialog.getByRole('button', { name: 'ডেবিট বা ক্রেডিট কার্ড' }).click();
    const proceed = dialog.getByRole('button', { name: /টিকিট কিনুন ও আনলক করুন/ });
    await expect(proceed).toBeVisible();
    await proceed.click();

    // While verification is delayed the pending state is visible.
    await expect(dialog.getByText('পেমেন্ট যাচাই করা হচ্ছে...').first()).toBeVisible();
    await expect(dialog.getByText('পেমেন্ট পেন্ডিং আছে (যাচাই বাকি)').first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(dialog).toContainText('GK-E2E-ORDER-1');
    await expect(dialog.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeVisible();
    expect(calls.create).toBe(1);
    expect(calls.verify).toBeGreaterThanOrEqual(1);

    // Close dialog back to the story.
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('main h1')).toHaveText(STORY_TITLE);

    expect(externalRequests.filter((u) => /cashfree|razorpay/i.test(u))).toEqual([]);
  });

  test('mock payment success state renders and Return to Story navigates back', async ({
    page,
    externalRequests,
  }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);
    const token = await page.evaluate(() => localStorage.getItem('goppo_kahini_token'));
    const bootstrapRes = await page.request.get('/api/bootstrap', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const bootstrap = await bootstrapRes.json();
    const buyerUser = bootstrap.user;
    const verifiedOrder = baseOrder({
      status: 'VERIFIED',
      gatewayProvider: 'sandbox',
      verifiedAt: new Date().toISOString(),
    });

    const calls = await mockPaymentApi(page, {
      verify: async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            verified: true,
            alreadyVerified: false,
            order: verifiedOrder,
            user: {
              ...buyerUser,
              purchasedStoryIds: [STORY_ID],
            },
            orders: [verifiedOrder],
          }),
        });
      },
    });

    const dialog = await openCheckout(page);
    await dialog.getByRole('button', { name: /টিকিট কিনুন ও আনলক করুন/ }).click();

    await expect(
      dialog.getByRole('heading', {
        name: 'পেমেন্ট সফল হয়েছে · এই গল্পের সকল পর্ব স্থায়ীভাবে আনলক হয়েছে',
      }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(dialog).toContainText('GK-E2E-ORDER-1');
    await expect(dialog).toContainText('₹9');

    const returnBtn = dialog.getByRole('button', { name: 'Return to Story' });
    await expect(returnBtn).toBeVisible();
    await returnBtn.click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(/\/story\/bn-bhanga-mandir$/);
    await expect(page.locator('main h1')).toHaveText(STORY_TITLE);

    expect(calls.create).toBe(1);
    expect(calls.verify).toBe(1);
    expect(externalRequests.filter((u) => /cashfree|razorpay/i.test(u))).toEqual([]);
  });

  test('mock payment failure state renders error and returns to the story', async ({ page }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);
    await mockPaymentApi(page, {
      create: async (route) => {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'E2E mocked payment failure' }),
        });
      },
    });

    const dialog = await openCheckout(page);
    await dialog.getByRole('button', { name: /টিকিট কিনুন ও আনলক করুন/ }).click();

    await expect(dialog.getByText('পেমেন্ট সম্পন্ন হয়নি')).toBeVisible({ timeout: 10_000 });
    await expect(dialog).toContainText('E2E mocked payment failure');
    await expect(dialog.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeVisible();

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('main h1')).toHaveText(STORY_TITLE);
  });

  test('Cashfree return URL with cf_order_id verifies payment and shows the success screen', async ({
    page,
  }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);
    const token = await page.evaluate(() => localStorage.getItem('goppo_kahini_token'));
    const bootstrapRes = await page.request.get('/api/bootstrap', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const bootstrap = await bootstrapRes.json();
    const returnOrderId = 'GK-E2E-RETURN-1';
    const verifiedOrder = baseOrder({
      orderId: returnOrderId,
      status: 'VERIFIED',
      gatewayProvider: 'cashfree',
      verifiedAt: new Date().toISOString(),
    });
    let verifyCalls = 0;

    await page.route(`**/api/orders/${returnOrderId}/verify`, async (route) => {
      verifyCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          verified: true,
          alreadyVerified: false,
          order: verifiedOrder,
          user: { ...bootstrap.user, purchasedStoryIds: [STORY_ID] },
          orders: [verifiedOrder],
        }),
      });
    });

    await page.goto(`${STORY_PATH}?cf_order_id=${returnOrderId}`, { waitUntil: 'networkidle' });

    const successDialog = page.getByRole('dialog', { name: 'Payment Successful' });
    await expect(successDialog).toBeVisible({ timeout: 10_000 });
    await expect(successDialog).toContainText(returnOrderId);
    await expect(page).not.toHaveURL(/cf_order_id=/);
    expect(verifyCalls).toBeGreaterThanOrEqual(1);
  });

  test('Cashfree return with an unverified payment does not show success or unlock the story', async ({
    page,
  }) => {
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);
    const returnOrderId = 'GK-E2E-RETURN-2';
    const pendingOrder = baseOrder({
      orderId: returnOrderId,
      status: 'PENDING',
      gatewayProvider: 'cashfree',
    });

    await page.route(`**/api/orders/${returnOrderId}/verify`, async (route) => {
      await route.fulfill({
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({
          verified: false,
          reason: 'PAYMENT_NOT_COMPLETED',
          order: pendingOrder,
          orders: [pendingOrder],
        }),
      });
    });

    await page.goto(`${STORY_PATH}?cf_order_id=${returnOrderId}`, { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('status').filter({ hasText: returnOrderId }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('dialog', { name: 'Payment Successful' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'টিকিট কিনুন · ₹9' }).first()).toBeVisible();
  });
});
