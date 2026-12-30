import type { Page } from '@playwright/test';
import { test, expect, loginWithLocalMock, E2E_ACCOUNTS } from './fixtures';
import { createTestWav } from './support/audio';

const WAV_20S = createTestWav(20, 8000, 440);

async function mockAudio(
  page: Page,
  options: { status?: number; delay?: Promise<void> } = {},
): Promise<void> {
  await page.route('**/api/audio/**', async (route) => {
    if (options.delay) await options.delay;
    if (options.status && options.status !== 200) {
      await route.fulfill({ status: options.status, contentType: 'text/plain', body: 'error' });
      return;
    }
    const total = WAV_20S.length;
    const rangeHeader = route.request().headers()['range'];
    const match = rangeHeader ? /bytes=(\d*)-(\d*)/.exec(rangeHeader) : null;
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      const chunk = WAV_20S.subarray(start, end + 1);
      await route.fulfill({
        status: 206,
        headers: {
          'Content-Type': 'audio/wav',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(chunk.length),
        },
        body: chunk,
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total),
      },
      body: WAV_20S,
    });
  });
}

async function ensurePlaying(page: Page): Promise<void> {
  const audioPaused = await page.locator('audio').evaluate((el) => (el as HTMLAudioElement).paused);
  if (audioPaused) {
    const playBtn = page.getByRole('button', { name: 'Play' }).first();
    if (await playBtn.isVisible().catch(() => false)) await playBtn.click();
  }
  await expect(page.getByRole('button', { name: 'Pause' }).first()).toBeVisible({
    timeout: 10_000,
  });
}

test.describe('D. Audio Player', () => {
  test('trailer player renders, plays/pauses, shows progress, and supports seeking and skipping', async ({
    page,
  }) => {
    await mockAudio(page);
    await page.goto('/story/bn-bhanga-mandir');

    await page.getByRole('button', { name: 'ফ্রি প্রিভিউ শুনুন' }).click();
    await expect(page.locator('audio')).toHaveCount(1);
    await expect(page.locator('audio')).toHaveAttribute(
      'src',
      /\/api\/audio\/bn-bhanga-mandir\/trailer\/trailer\.wav/,
    );

    // Player bar is visible with title and time label.
    await expect(page.getByRole('button', { name: 'পূর্ণ প্লেয়ার খুলুন' })).toBeVisible();
    await ensurePlaying(page);

    // Play/pause toggle.
    await page.getByRole('button', { name: 'Pause' }).first().click();
    await expect(page.getByRole('button', { name: 'Play' }).first()).toBeVisible();
    expect(await page.locator('audio').evaluate((el) => (el as HTMLAudioElement).paused)).toBe(true);

    await page.getByRole('button', { name: 'Play' }).first().click();
    await expect(page.getByRole('button', { name: 'Pause' }).first()).toBeVisible();

    // Wait for metadata + progress update, then open the full player.
    await expect
      .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).duration), {
        timeout: 10_000,
      })
      .toBeGreaterThan(10);
    await expect
      .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime), {
        timeout: 10_000,
      })
      .toBeGreaterThan(0);

    await page.getByRole('button', { name: 'পূর্ণ প্লেয়ার খুলুন' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const timeline = dialog.getByRole('slider', { name: 'Audio playback timeline' });
    await expect(timeline).toBeVisible();
    await expect
      .poll(async () => Number(await timeline.inputValue()))
      .toBeGreaterThan(0);

    // Seek control: set the range to 8 seconds.
    await timeline.evaluate((el) => {
      const input = el as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, '8');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect
      .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime))
      .toBeGreaterThan(7);
    await expect(dialog).toContainText('0:08');

    // Skip forward / backward 10 seconds.
    await dialog.getByRole('button', { name: '১০ সেকেন্ড সামনে' }).click();
    await expect
      .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime))
      .toBeGreaterThan(17);

    await dialog.getByRole('button', { name: '১০ সেকেন্ড পিছনে' }).click();
    await expect
      .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime))
      .toBeLessThan(10);

    // Close player.
    await dialog.getByRole('button', { name: 'বন্ধ করুন' }).click();
    await expect(page.locator('audio')).toHaveCount(0);
  });

  test('episode navigation switches episodes with next/previous controls', async ({ page }) => {
    await mockAudio(page);
    await loginWithLocalMock(page, E2E_ACCOUNTS.buyer.email);

    await page.goto('/series/bn-zamindar-bari');
    await page.getByRole('button', { name: 'ফ্রি শুনুন', exact: true }).first().click();

    await expect(page.locator('audio')).toHaveAttribute(
      'src',
      /\/api\/audio\/bn-zamindar-bari\/episode\/bn-zb-ep1\.wav/,
    );
    await page.getByRole('button', { name: 'পূর্ণ প্লেয়ার খুলুন' }).click();

    const dialog = page.getByRole('dialog', { name: 'পর্ব ১: ভাঙ্গা দেউড়ির লণ্ঠন' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'এই ধারাবাহিকের পর্বসমূহ' })).toBeVisible();

    const prevBtn = dialog.getByRole('button', { name: 'পূর্ববর্তী পর্ব' });
    const nextBtn = dialog.getByRole('button', { name: 'পরবর্তী পর্ব' });
    await expect(prevBtn).toBeDisabled();
    await expect(nextBtn).toBeEnabled();

    await nextBtn.click();
    const dialogEp2 = page.getByRole('dialog', { name: 'পর্ব ২: নাচঘরের পুরনো ঘড়ি' });
    await expect(dialogEp2).toBeVisible();
    await expect(page.locator('audio')).toHaveAttribute(
      'src',
      /\/api\/audio\/bn-zamindar-bari\/episode\/bn-zb-ep2\.wav/,
    );
    await expect(dialogEp2.getByRole('button', { name: 'পূর্ববর্তী পর্ব' })).toBeEnabled();

    await dialogEp2.getByRole('button', { name: 'পূর্ববর্তী পর্ব' }).click();
    await expect(page.getByRole('dialog', { name: 'পর্ব ১: ভাঙ্গা দেউড়ির লণ্ঠন' })).toBeVisible();
  });

  test('shows loading state while audio is slow and error state when stream fails', async ({
    page,
  }) => {
    let releaseAudio: () => void = () => {};
    const slowGate = new Promise<void>((resolve) => {
      releaseAudio = resolve;
    });
    await mockAudio(page, { delay: slowGate });

    await page.goto('/story/bn-bhanga-mandir');
    await page.getByRole('button', { name: 'ফ্রি প্রিভিউ শুনুন' }).click();

    // Loading state: player is present before the stream resolves.
    await expect(page.getByRole('button', { name: 'পূর্ণ প্লেয়ার খুলুন' })).toBeVisible();
    await expect(page.locator('audio')).toHaveAttribute('src', /\/api\/audio\//);
    await expect(page.locator('audio')).toHaveJSProperty('readyState', 0);
    await expect(page.locator('body')).toContainText('00:00 / 00:00');

    releaseAudio();
    await expect
      .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).duration), {
        timeout: 10_000,
      })
      .toBeGreaterThan(10);

    // Error state: a separate page with a failing audio stream.
    const errPage = await page.context().newPage();
    await errPage.route('**/api/audio/**', (route) =>
      route.fulfill({ status: 500, contentType: 'text/plain', body: 'audio error' }),
    );
    await errPage.goto('/story/bn-bhanga-mandir');
    await errPage.getByRole('button', { name: 'ফ্রি প্রিভিউ শুনুন' }).click();
    await errPage.getByRole('button', { name: 'পূর্ণ প্লেয়ার খুলুন' }).click();
    await expect(errPage.getByRole('dialog')).toContainText(
      'Audio stream unavailable or requires verified entitlement.',
    );
  });
});
