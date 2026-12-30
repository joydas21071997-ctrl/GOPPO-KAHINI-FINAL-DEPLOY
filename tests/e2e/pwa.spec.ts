import { test, expect } from './fixtures';

// PWA tests need real service worker registration and offline cache behavior.
test.use({ serviceWorkers: 'allow' });

test.describe('G. PWA', () => {
  test('manifest loads and service worker registers', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');

    const manifestRes = await page.request.get('/manifest.json');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('Goppo Kahini');
    expect(manifest.name).toContain('Goppo Kahini');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);

    const appOrigin = new URL(page.url()).origin;
    expect(appOrigin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const sw = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return null;
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 12_000)),
      ]);
      if (!registration) return null;
      return {
        scope: registration.scope,
        active: Boolean(registration.active),
      };
    });
    expect(sw).not.toBeNull();
    expect(sw?.scope).toBe(`${appOrigin}/`);
    expect(sw?.active).toBe(true);
  });

  test('offline indicator appears and cached shell is available offline', async ({ page, context }) => {
    await page.goto('/');
    await expect(page.locator('main h1').first()).toHaveText('নিশুতিপুরের জমিদারবাড়ি');

    // Wait for the service worker to control the page, then reload once online so
    // the navigation response is cached by the NetworkFirst pages cache.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, {
      timeout: 12_000,
    });
    await expect(page.locator('main h1').first()).toHaveText('নিশুতিপুরের জমিদারবাড়ি');

    await context.setOffline(true);
    await expect(page.getByText('অফলাইন মোড — সংরক্ষিত তথ্য ব্যবহৃত হচ্ছে')).toBeVisible();

    // Offline reload should be served from the service worker cache (where supported).
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('header')).toBeVisible({ timeout: 12_000 });
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByText('অফলাইন মোড — সংরক্ষিত তথ্য ব্যবহৃত হচ্ছে')).toBeVisible();
    await context.setOffline(false);
  });

  test('installability UI appears when a beforeinstallprompt event is available', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt') as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string; platform: string }>;
      };
      event.prompt = async () => {
        (window as unknown as { __e2eInstallPromptCalled?: boolean }).__e2eInstallPromptCalled = true;
      };
      event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
      window.dispatchEvent(event);
    });

    const installBtn = page.getByTitle('অ্যাপ হিসেবে ফোনে/পিসিতে ইনস্টল করুন');
    await expect(installBtn).toBeVisible();
    await installBtn.click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __e2eInstallPromptCalled?: boolean }).__e2eInstallPromptCalled === true,
        ),
      )
      .toBe(true);
  });
});
