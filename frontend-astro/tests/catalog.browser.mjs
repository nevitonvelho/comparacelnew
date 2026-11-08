import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import packaged from '@sparticuz/chromium';
import { startPreview } from './preview.mjs';
const catalogFile = process.env.ASTRO_CATALOG_FILE ? resolve(process.env.ASTRO_CATALOG_FILE) : fileURLToPath(new URL('../../data/migration-private/astro-home-catalog.json', import.meta.url));
const products = JSON.parse(await readFile(catalogFile, 'utf8'));
const preview = await startPreview({ catalogFile });
const browser = await chromium.launch({ executablePath: await packaged.executablePath(), headless: true, args: packaged.args });
const output = new URL('../../reports/astro-catalog/', import.meta.url);
await mkdir(output, { recursive: true });
const checks = [], errors = [], failedLocalAssets = [], remoteImageFailures = [];
try {
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(60000);
  page.on('requestfailed', request => { if (request.resourceType() === 'image' && !request.url().startsWith('http://127.0.0.1:14321')) remoteImageFailures.push({url:request.url(),error:request.failure()?.errorText}); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().startsWith('http://127.0.0.1:14321/brand/') && response.status() >= 400) failedLocalAssets.push(new URL(response.url()).pathname); });
  await page.goto('http://127.0.0.1:14321/catalogo', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => [...document.querySelectorAll('astro-island')].every(i => !i.hasAttribute('ssr')));
  const productHref = await page.locator('.product-card h3 a').first().getAttribute('href');
  const paths = ['/', '/catalogo', '/celulares', productHref, '/comparar', '/minha-conta', '/sobre'];
  for (const path of paths) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const response = await page.goto(`http://127.0.0.1:14321${path}`, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200, path);
      await page.waitForFunction(() => [...document.querySelectorAll('astro-island')].every(i => !i.hasAttribute('ssr')));
      await page.locator('main h1').waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${path} at ${width}px`);
      await page.waitForFunction(() => [...document.querySelectorAll('main img')].some(i => i.complete && i.naturalWidth > 0), null, { timeout: 5000 }).catch(() => {});
      const filename = `${path.split('?')[0].replaceAll('/', '_')}-${width}.png`;
      await page.screenshot({ path: new URL(filename, output).pathname, fullPage: true });
      const brokenBrand = await page.locator('img[src^="/brand/"]').evaluateAll(images => images.filter(i=>i.complete && !i.naturalWidth).map(i=>i.getAttribute('src')));
      assert.deepEqual(brokenBrand, [], path);
      checks.push({ path, width, status: response.status(), screenshot: filename });
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failedLocalAssets, []);
  await writeFile(new URL('validation.json', output), JSON.stringify({ status:'passed', source:'local sanitized catalog snapshot', products:products.length, checks, browserErrors:errors, failedLocalAssets, remoteImageFailures }, null, 2)+'\n');
  console.log(JSON.stringify({ status:'passed', products:products.length, checks:checks.length }));
} finally { await browser.close(); await preview.close(); }
