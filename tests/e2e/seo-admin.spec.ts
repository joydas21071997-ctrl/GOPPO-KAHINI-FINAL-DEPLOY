import { test, expect, registerWithLocalMock } from './fixtures';

test.describe('K. SEO and Admin Access Control', () => {
  test('robots.txt and sitemap.xml expose public story and episode URLs', async ({ page }) => {
    const robots = await page.request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain('User-agent: *');
    expect(robotsText).toContain('Allow: /');
    expect(robotsText).toContain('Disallow: /api/');
    expect(robotsText).toMatch(/Sitemap: http:\/\/127\.0\.0\.1:\d+\/sitemap\.xml/);

    const sitemap = await page.request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()['content-type'] || '').toContain('application/xml');
    const sitemapText = await sitemap.text();
    expect(sitemapText).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemapText).toContain('/story/bn-bhanga-mandir</loc>');
    expect(sitemapText).toContain('/series/bn-zamindar-bari</loc>');
    expect(sitemapText).toContain('/episode/bn-zb-ep1</loc>');
  });

  test('admin studio is gated and admin APIs reject unauthenticated or listener access', async ({
    page,
  }) => {
    await page.goto('/admin');
    await expect(page.locator('main h1')).toHaveText('Goppo Kahini · সুরক্ষিত স্টুডিও লগইন');
    await expect(page.locator('main')).not.toContainText('অ্যাডমিন স্টুডিও');

    // Signed-out admin APIs are blocked.
    expect((await page.request.get('/api/admin/export')).status()).toBe(403);
    expect(
      (
        await page.request.post('/api/admin/stories', {
          data: { title: 'E2E Illegal Story', language: 'bn', genre: 'ভৌতিক' },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post('/api/admin/import', {
          data: { stories: [] },
        })
      ).status(),
    ).toBe(403);

    // Authenticated listener still cannot use admin or content-management APIs.
    const email = `listener.admin.${Date.now()}@example.test`;
    await registerWithLocalMock(page, email, 'E2E Listener Only');
    const token = await page.evaluate(() => localStorage.getItem('goppo_kahini_token'));
    const authHeaders = { Authorization: `Bearer ${token}` };

    expect((await page.request.get('/api/admin/export', { headers: authHeaders })).status()).toBe(403);
    expect(
      (
        await page.request.post('/api/admin/stories', {
          headers: authHeaders,
          data: { title: 'E2E Illegal Story', language: 'bn', genre: 'ভৌতিক' },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post('/api/admin/import', {
          headers: authHeaders,
          data: { stories: [{ id: 'fake', title: 'Fake' }] },
        })
      ).status(),
    ).toBe(403);

    // Public bootstrap only exposes published stories.
    const bootstrap = await (await page.request.get('/api/bootstrap')).json();
    expect(Array.isArray(bootstrap.stories)).toBe(true);
    expect(bootstrap.stories.length).toBeGreaterThan(0);
    expect(bootstrap.stories.every((s: { publicationStatus?: string }) => s.publicationStatus === 'published')).toBe(
      true,
    );
  });
});
