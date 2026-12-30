import { test as base, expect, type ConsoleMessage, type Page } from '@playwright/test';
import { E2E_ACCOUNTS } from './support/seed.ts';

interface Fixtures {
  consoleErrors: string[];
  externalRequests: string[];
}

function isExternal(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost';
  } catch {
    return false;
  }
}

/**
 * Blocks every external network request so E2E tests never reach production
 * services, analytics, fonts, payment SDKs or notifications. Known harmless
 * static hosts get empty responses to avoid noisy console failures.
 */
async function installSafetyRoutes(page: Page, externalRequests: string[]): Promise<void> {
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (!isExternal(url)) {
      await route.continue();
      return;
    }
    externalRequests.push(url);
    const host = new URL(url).hostname;
    if (host === 'www.googletagmanager.com' || host === 'www.google-analytics.com') {
      await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
      return;
    }
    if (host === 'fonts.googleapis.com') {
      await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      return;
    }
    if (host === 'fonts.gstatic.com') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.abort();
  });
}

export const test = base.extend<Fixtures>({
  externalRequests: async ({ page }, use) => {
    const list: string[] = [];
    await installSafetyRoutes(page, list);
    await use(list);
  },
  consoleErrors: async ({ page }, use, testInfo) => {
    const errors: string[] = [];
    const onConsole = (msg: ConsoleMessage) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    };
    page.on('console', onConsole);
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    await use(errors);
    page.off('console', onConsole);
    if (errors.length > 0) {
      await testInfo.attach('browser-console-errors', {
        body: errors.join('\n'),
        contentType: 'text/plain',
      });
    }
  },
});

export { expect };

export async function loginWithLocalMock(page: Page, email: string): Promise<void> {
  await page.goto('/account');
  const form = page.locator('main form').first();
  await expect(form.locator('input[type="email"]')).toBeVisible();
  await form.locator('input[type="email"]').fill(email);
  await form.locator('button[type="submit"]').click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('goppo_kahini_token')))
    .toBeTruthy();
  await expect(page.locator('main h1')).toHaveText('আমার লাইব্রেরি, ক্রয় ও প্রোফাইল');
}

export async function registerWithLocalMock(
  page: Page,
  email: string,
  name: string,
): Promise<void> {
  await page.goto('/account');
  const form = page.locator('main form').first();
  await form.getByRole('button', { name: 'ফ্রি রেজিস্ট্রেশন', exact: true }).click();
  await form.locator('input[type="text"]').fill(name);
  await form.locator('input[type="email"]').fill(email);
  // First checkbox is required terms acceptance; second is optional marketing consent.
  await form.locator('input[type="checkbox"]').first().check();
  await form.locator('button[type="submit"]').click();
  await expect(page.locator('header').getByText(name).first()).toBeVisible();
}

export async function logout(page: Page): Promise<void> {
  await page.goto('/account');
  await page.getByRole('button', { name: 'লগআউট' }).click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('goppo_kahini_token')))
    .toBeNull();
  await expect(page.locator('header').getByRole('link', { name: 'লগইন / রেজিস্ট্রেশন' })).toBeVisible();
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  expect(
    metrics.documentWidth,
    `document scrollWidth ${metrics.documentWidth} exceeds viewport ${metrics.viewportWidth}`,
  ).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.bodyWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
}

export { E2E_ACCOUNTS };
