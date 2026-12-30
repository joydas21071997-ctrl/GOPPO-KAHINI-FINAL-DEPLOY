import { test, expect, E2E_ACCOUNTS } from './fixtures';

const STORY_PATH = '/story/bn-bhanga-mandir';
const STORY_TITLE = 'ভাঙা মন্দিরের প্রদীপ';
const SERIES_TITLE = 'নিশুতিপুরের জমিদারবাড়ি';

test.describe('H. Story Sharing and Affiliate Short Links', () => {
  test('story page exposes SEO meta tags, title, cover and a working share modal', async ({
    page,
    consoleErrors,
  }) => {
    const response = await page.goto(STORY_PATH);
    expect(response?.status()).toBe(200);

    await expect(page.locator('main h1')).toHaveText(STORY_TITLE);
    await expect(page.locator('main img[alt="ভাঙা মন্দিরের প্রদীপ"]').first()).toBeVisible();

    // The app keeps the canonical URL in sync with the current story route.
    const storyUrl = `${new URL(page.url()).origin}${STORY_PATH}`;
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', storyUrl);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Goppo Kahini/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /^https?:\/\/.+\/assets\//);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', /Goppo Kahini/);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', /^https?:\/\/.+\/assets\//);

    // Share modal uses the current story URL and title.
    await page
      .getByRole('button', { name: '\u09b6\u09c7\u09df\u09be\u09b0 \u0995\u09b0\u09c1\u09a8' })
      .click();
    await expect(
      page.getByRole('heading', {
        name: '\u09b8\u09cb\u09b6\u09cd\u09af\u09be\u09b2 \u09ae\u09bf\u09a1\u09bf\u09df\u09be\u09df \u09b6\u09c7\u09df\u09be\u09b0 \u0995\u09b0\u09c1\u09a8',
      }),
    ).toBeVisible();
    await expect(page.locator('input[readonly]')).toHaveValue(storyUrl);
    const encodedUrl = encodeURIComponent(storyUrl);
    await expect(page.locator('a[href*="facebook.com/sharer"]')).toHaveAttribute(
      'href',
      `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    );
    await expect(page.locator('a[href*="twitter.com/intent/tweet"]')).toHaveAttribute(
      'href',
      new RegExp(`url=${encodedUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    );
    await expect(page.locator('a[href*="api.whatsapp.com/send"]')).toHaveAttribute(
      'href',
      new RegExp(encodedUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
    expect(consoleErrors).toEqual([]);
  });

  test('affiliate short link redirects to the story, sets attribution cookie and returns social metadata', async ({
    page,
  }) => {
    const shortCode = E2E_ACCOUNTS.approved.shortCode;
    const res = await page.request.get(`/r/${shortCode}`, { maxRedirects: 0 });
    expect(res.status()).toBe(302);

    const location = res.headers()['location'] || '';
    const parsed = new URL(location);
    expect(parsed.pathname).toBe('/story/bn-zamindar-bari');
    expect(parsed.searchParams.get('aff')).toBe(shortCode);

    const setCookie = res.headers()['set-cookie'] || '';
    expect(setCookie).toContain('goppo_aff_vid=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const html = await res.text();
    expect(html).toContain(`<title>${SERIES_TITLE} – Goppo Kahini</title>`);
    expect(html).toContain(`<meta property="og:title" content="${SERIES_TITLE} – Goppo Kahini" />`);
    expect(html).toContain('<meta property="og:description"');
    expect(html).toContain('<meta property="og:image" content="https://');
    expect(html).toContain('<meta property="og:url" content="https://goppokahini.in/story/bn-zamindar-bari" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain(`<meta name="twitter:title" content="${SERIES_TITLE} – Goppo Kahini" />`);
    expect(html).toContain('<meta name="twitter:description"');
    expect(html).toContain('<meta name="twitter:image" content="https://');
    expect(html).toContain(`<meta http-equiv="refresh" content="0;url=${location}" />`);
    expect(html).toContain(shortCode);
  });

  test('invalid affiliate short code returns 404 without redirect or attribution cookie', async ({
    page,
  }) => {
    const res = await page.request.get('/r/INVALID-E2E-CODE', { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    expect(res.headers()['location']).toBeUndefined();
    expect(res.headers()['set-cookie'] || '').not.toContain('goppo_aff_vid=');
    const body = await res.json();
    expect(body).toEqual({ error: 'Referral link not found.' });
  });

  test('normal story URL does not set affiliate attribution', async ({ page }) => {
    const res = await page.request.get('/story/bn-bhanga-mandir', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    expect(res.headers()['set-cookie'] || '').not.toContain('goppo_aff_vid=');
  });
});
