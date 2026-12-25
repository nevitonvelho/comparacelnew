import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const origin = new URL(process.env.TEST_ADMIN_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
const browser = await chromium.launch({ executablePath: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(existsSync), headless: true, args: ['--renderer-process-limit=2'] });
try {
  const context = await browser.newContext();
  let providerTarget;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin.origin && url.pathname === '/painel/seo/conectar') {
      // Intercept the local 302 itself: browser redirect chains can bypass
      // routing for their later hops. Never allow the Google hop onto the wire.
      const response = await route.fetch({ maxRedirects: 0 });
      assert.equal(response.status(), 302);
      providerTarget = new URL(response.headers().location);
      assert.equal(providerTarget.origin, 'https://accounts.google.com');
      const headers = { ...response.headers(), 'content-type': 'text/html' };
      delete headers.location;
      return route.fulfill({ response, status: 200, headers, body: '<p>Fixture OAuth provider</p>' });
    }
    if (url.origin === origin.origin) return route.continue();
    return route.abort();
  });
  await context.addCookies([{ name: 'session', value: process.env.TEST_ADMIN_COOKIE, url: origin.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin.origin}/painel/seo`);
  await page.getByRole('link', { name: 'Autorizar Search Console' }).click();
  await page.getByText('Fixture OAuth provider').waitFor();
  assert.equal(providerTarget.searchParams.get('state'), 'fixture-state');
  const scoped = (await context.cookies()).find(c => c.name === 'comparacel_search_oauth');
  assert.ok(scoped);
  assert.equal(scoped.path, '/api/admin/seo/oauth');
  assert.equal(scoped.httpOnly, true);
  assert.equal((await context.cookies()).some(c => c.name === 'unrelated'), false);

  const callback = page.waitForResponse(r => r.url().includes('/api/admin/seo/oauth/callback'));
  await page.goto(`${origin.origin}/api/admin/seo/oauth/callback?state=fixture-state&code=fixture-code`);
  await page.waitForURL(`${origin.origin}/painel/seo?search-console=connected`);
  assert.equal((await callback).headers()['referrer-policy'], 'no-referrer');
  assert.equal((await context.cookies()).some(c => c.name === 'comparacel_search_oauth'), false);
  assert.deepEqual(errors, []);
  console.log('Browser: Search Console start, scoped cookie, callback, fixed return origin and cookie removal passed.');
} finally {
  await browser.close();
}
