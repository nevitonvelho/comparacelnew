import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import packaged from '@sparticuz/chromium';
import { mkdir, writeFile } from 'node:fs/promises';

const output = new URL('../../reports/astro-home/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: await packaged.executablePath(), headless: true, args: packaged.args });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
page.on('pageerror', error => errors.push(error.message));
try {
  const response = await page.goto(process.env.ASTRO_PREVIEW_URL || 'http://127.0.0.1:4321', { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200);
  await page.locator('.product-card:visible img').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.match(await page.locator('h1').innerText(), /Sem tanta dúvida/);
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('.product-card:visible').count(), 6);
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex, nofollow');
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://comparacel.com.br/');
  assert.equal(await page.locator('form[role="search"] input').getAttribute('name'), 'q');
  const schema = await page.locator('script[type="application/ld+json"]').allTextContents();
  assert.deepEqual(schema.map(s => JSON.parse(s)['@type']), ['WebSite', 'ItemList']);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: new URL('desktop.png', output).pathname, fullPage: true });

  await page.locator('.categories-trigger').click();
  assert.equal(await page.locator('.category-dropdown').getAttribute('open'), '');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.category-dropdown').getAttribute('open'), null);
  await page.locator('[data-compare-pair]').click();
  assert.equal(await page.locator('[data-comparison-dock]').isVisible(), true);
  assert.equal(await page.locator('[data-compare-count]').innerText(), '2');
  assert.match(await page.locator('[data-dock-link]').getAttribute('href'), /\/comparar\/.+-vs-.+/);
  assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('comparacel-selection')).length), 2);
  await page.locator('[data-clear-comparison]').click();
  assert.equal(await page.locator('[data-comparison-dock]').isVisible(), false);
  await page.locator('.product-card:visible [data-favorite]').first().click();
  assert.match(await page.locator('[data-toast-message]').innerText(), /Entre com Google/);
  await page.locator('[data-toast-close]').click();
  // Comparison enforces compatible categories and the existing two-product contract.
  await page.locator('.product-card:visible').nth(0).hover();
  await page.locator('.product-card:visible [data-select-product]').nth(0).click();
  await page.locator('.product-card:visible').nth(2).hover();
  await page.locator('.product-card:visible [data-select-product]').nth(2).click();
  assert.match(await page.locator('[data-toast-message]').innerText(), /mesma categoria/);
  await page.locator('[data-clear-comparison]').click();
  await page.locator('[data-toast-close]').click();
  await page.locator('[data-product-tab="price"]').click();
  const prices = await page.locator('.product-card:visible').evaluateAll(cards => cards.map(c => Number(c.dataset.price)));
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  await page.locator('[data-product-tab="offers"]').click();
  assert.equal(await page.locator('.product-card:visible[data-promotion="false"]').count(), 0);
  await page.locator('[data-product-tab="featured"]').click();
  // Load all visible lazy images before checking remote catalog assets.
  await page.locator('.site-footer').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const broken = await page.locator('img:visible').evaluateAll(images => images.filter(i => !i.complete || !i.naturalWidth).map(i => i.src));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.equal(await page.locator('.product-card:visible').count(), 6);
  await page.screenshot({ path: new URL('mobile.png', output).pathname, fullPage: true });
  for (const width of [320, 640, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Overflow at ${width}px`);
  }
  assert.deepEqual(errors, []);
  const report = { status: 'passed', checks: ['server HTML', 'SEO metadata and JSON-LD', 'real catalog cards', 'category dropdown', 'guest favorites', 'comparison selection and category constraint', 'price sorting', 'offer filtering', 'responsive widths 320–1920'], brokenImages: broken, browserErrors: errors };
  await writeFile(new URL('validation.json', output), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
  assert.deepEqual(broken, [], 'Catalog image failed to load');
} finally { await browser.close(); }
