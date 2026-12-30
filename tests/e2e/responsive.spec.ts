import { test, expect, expectNoHorizontalOverflow } from './fixtures';

const VIEWPORTS = [
  { label: 'Desktop 1920x1080', width: 1920, height: 1080 },
  { label: 'Laptop 1366x768', width: 1366, height: 768 },
  { label: 'Mobile 390x844', width: 390, height: 844 },
  { label: 'Small mobile 360x800', width: 360, height: 800 },
];

async function collectInaccessibleControls(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const issues: string[] = [];
    const controls = Array.from(
      document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea'),
    );
    for (const el of controls) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (
        rect.width === 0 ||
        rect.height === 0 ||
        style.display === 'none' ||
        style.visibility === 'hidden'
      ) {
        continue;
      }
      const type = el.getAttribute('type') || '';
      if (type === 'hidden') continue;
      const ariaLabel = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title');
      const text = (el.textContent || '').trim();
      const alt = el.querySelector('img')?.getAttribute('alt') || '';
      const placeholder = el.getAttribute('placeholder') || '';
      const id = el.getAttribute('id');
      const label = id
        ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent?.trim() || ''
        : '';
      const wrappedLabel = el.closest('label')?.textContent?.trim() || '';
      const name = ariaLabel || text || alt || placeholder || label || wrappedLabel;
      if (!name) {
        issues.push(`${el.tagName} (href=${el.getAttribute('href') || ''}) has no accessible name`);
      }
    }
    return issues.slice(0, 25);
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`Responsive: ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('homepage, navigation, story, login and affiliate pages lay out without overflow', async ({
      page,
      consoleErrors,
    }) => {
      await page.goto('/');
      await expect(page.locator('main h1').first()).toHaveText('নিশুতিপুরের জমিদারবাড়ি');
      await expectNoHorizontalOverflow(page);

      // Navigation works at every size (hamburger drawer on mobile, inline nav on desktop).
      if (viewport.width < 1024) {
        const menuButton = page.getByRole('button', { name: 'Toggle Menu' });
        await expect(menuButton).toBeVisible();
        await menuButton.click();
        const storiesLink = page.getByRole('link', { name: 'সব গল্প' }).last();
        await expect(storiesLink).toBeVisible();
        await storiesLink.click();
      } else {
        const storiesLink = page.getByRole('navigation').getByRole('link', { name: 'সব গল্প' });
        await expect(storiesLink).toBeVisible();
        await storiesLink.click();
      }
      await expect(page).toHaveURL(/\/stories$/);
      await expectNoHorizontalOverflow(page);

      await page.goto('/series/bn-zamindar-bari');
      await expect(page.locator('main h1')).toHaveText('নিশুতিপুরের জমিদারবাড়ি');
      await expect(page.getByRole('button', { name: 'ফ্রি প্রিভিউ শুনুন' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect(await collectInaccessibleControls(page)).toEqual([]);

      // Checkout dialog fits within small mobile viewports too.
      await page.getByRole('button', { name: 'টিকিট কিনুন · ₹9' }).first().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeLessThanOrEqual(viewport.width);
      await expectNoHorizontalOverflow(page);
      await dialog.getByRole('button', { name: 'Close' }).click();

      await page.goto('/account');
      await expect(page.locator('main form input[type="email"]')).toBeVisible();
      await expect(page.getByRole('button', { name: 'ফ্রি লগইন করুন' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect(await collectInaccessibleControls(page)).toEqual([]);

      await page.goto('/affiliate');
      await expect(page.getByRole('heading', { name: 'Goppo Kahini অ্যাফিলিয়েট প্রোগ্রাম' })).toBeVisible();
      await expectNoHorizontalOverflow(page);

      expect(consoleErrors).toEqual([]);
    });
  });
}
