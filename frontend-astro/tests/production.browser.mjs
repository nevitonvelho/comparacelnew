import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import packaged from '@sparticuz/chromium';
import { mkdir, writeFile } from 'node:fs/promises';

const origin = process.env.ASTRO_ACCEPTANCE_URL || 'https://comparacel.com.br';
const output = new URL(process.env.ASTRO_ACCEPTANCE_OUTPUT || '../../reports/astro-production/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: await packaged.executablePath(), headless: true, args: packaged.args.filter(arg => arg !== '--disable-web-security') });
const checks = [], errors = [], imageChecks = [];
try {
  const page = await browser.newPage();
  // Validate installation without sending acceptance visits to marketing providers.
  await page.route('https://www.googletagmanager.com/**', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.route('https://pagead2.googlesyndication.com/**', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  page.on('requestfailed', request => { if (request.resourceType() === 'image') console.log(JSON.stringify({ imageFailure: request.url(), reason: request.failure()?.errorText })); });
  page.on('pageerror', error => errors.push(error.message));
  // Acceptance testing must not change public rankings or engagement counts.
  await page.route('**/api/engagement', route => route.fulfill({ json: { views: 0, likes: 0 } }));
  await page.route('**/api/product-metrics', route => route.fulfill({ json: { products: {} } }));
  const home = await page.goto(origin, { waitUntil: 'domcontentloaded' });
  assert.equal(home.status(), 200);
  const product = await page.locator('a[href^="/produto/"]').first().getAttribute('href');
  assert.ok(product);
  for (const width of (process.env.ASTRO_ACCEPTANCE_WIDTHS ? JSON.parse(process.env.ASTRO_ACCEPTANCE_WIDTHS) : [1440, 390, 320])) {
    await page.setViewportSize({ width, height: 1000 });
    for (const path of (process.env.ASTRO_ACCEPTANCE_PATHS ? JSON.parse(process.env.ASTRO_ACCEPTANCE_PATHS) : ['/', '/catalogo', '/celulares', product, '/comparar', '/comunidade', '/mais-acessados', '/minha-conta', '/blog', '/sobre'])) {
      const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 120000 });
      assert.equal(response.status(), 200, path);
      console.log(JSON.stringify({ path, width, phase: 'loaded' }));
      await page.waitForFunction(() => [...document.querySelectorAll('astro-island')].every(island => !island.hasAttribute('ssr')), null, { timeout: 30000 });
      await page.locator('main h1').waitFor();
      assert.equal(await page.locator('[data-page-loading-shell]').count(),1,path);
      assert.equal(await page.locator('[data-page-loading-shell]').isVisible(),false,`${path}: initial skeleton must clear when content arrives`);
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 5000))]));
      await page.evaluate(() => scrollTo(0, 0));
      assert.equal(await page.locator('.site-header').count(),1,path);
      assert.equal(await page.locator('.site-footer').count(),1,path);
      assert.equal(await page.locator('astro-island[renderer-url*=react]').count(),0,path);
      assert.match(await page.locator('body').evaluate(el => getComputedStyle(el).fontFamily),/Plus Jakarta Sans/,path);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${path}: overflow at ${width}`);
      const logos = page.locator('.site-header img[src^="/brand/comparacel"], .site-footer img[src^="/brand/comparacel"]');
      assert.ok(await logos.count() >= 2, path);
      await logos.evaluateAll(images => images.forEach(img => { img.loading = 'eager'; }));
      await page.waitForFunction(() => [...document.querySelectorAll('.site-header img[src^="/brand/comparacel"], .site-footer img[src^="/brand/comparacel"]')].every(img => img.complete && img.naturalWidth > 0), null, { timeout: 15000 });
      for (const logo of await logos.all()) {
        assert.match(await logo.getAttribute('src'), /^\/brand\/comparacel-logo(-light)?\.png$/, path);
        assert.ok(await logo.evaluate(img => img.naturalWidth > 0));
        assert.equal(await logo.evaluate(img => getComputedStyle(img).objectFit), 'contain');
      }
      if (path !== '/minha-conta') assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'index, follow', path);
      assert.equal(response.headers()['x-robots-tag']?.includes('noindex') || false, false);
      await page.evaluate(() => scrollTo(0, 0));
      if (path === '/') {
        const login = page.locator('.account-login');
        await page.waitForFunction(() => document.querySelector('.account-login:not(:disabled)'));
        assert.equal(await login.evaluate(button => getComputedStyle(button).backgroundColor), 'rgb(255, 255, 255)');
        await page.locator('.site-footer').scrollIntoViewIfNeeded();
        await page.waitForFunction(() => [...document.querySelectorAll('main img')].filter(img => img.getBoundingClientRect().width > 0).every(img => img.complete && img.naturalWidth > 0), null, { timeout: 20000 });
        const images = await page.locator('main img:visible').evaluateAll(images => images.map(img => ({ src: img.src, loaded: img.complete && img.naturalWidth > 0 })));
        imageChecks.push({ width, images: images.length, loaded: images.filter(image => image.loaded).length });
        assert.ok(images.every(image => image.loaded));
        await page.evaluate(() => scrollTo(0, 0));
      }
      await page.screenshot({ path: new URL(`${path === '/' ? 'home' : path.replaceAll('/', '_')}-${width}.png`, output).pathname, fullPage: false, timeout: 20000 });
      checks.push({ path, width, status: response.status() });
      console.log(JSON.stringify(checks.at(-1)));
    }
  }
  const session = await page.request.get(origin + '/api/auth/session');
  assert.equal(session.status(), 200);
  assert.equal((await session.json()).user, null);
  const google = await page.request.get(origin + '/api/auth/google', { maxRedirects: 0 });
  assert.equal(google.status(), 307);
  assert.ok(google.headers().location.startsWith('https://accounts.google.com/'));
  assert.deepEqual(errors, []);
  await writeFile(new URL('validation.json', output), JSON.stringify({ status: 'passed', checks, imageChecks, hydrationErrors: errors, anonymousSession: true, googleRedirect: true, interactiveGoogleLogin: 'requires user account' }, null, 2));
  console.log(JSON.stringify({ status: 'passed', pagesAndWidths: checks.length, hydrationErrors: errors, googleRedirect: true }));
} finally { if (errors.length) console.error(JSON.stringify({ hydrationErrors: errors })); await browser.close(); }
