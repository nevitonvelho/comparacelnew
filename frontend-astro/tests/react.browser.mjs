// Interactions of the React + Ant Design interface, against fixture data.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import packaged from '@sparticuz/chromium';
import { startPreview } from './preview.mjs';

const preview = await startPreview({ production: true }), origin = 'http://127.0.0.1:14321';
const browser = await chromium.launch({ executablePath: await packaged.executablePath(), headless: true, args: packaged.args.filter(arg => !/web-security|single-process|no-zygote|headless/.test(arg)) });
const errors = [];
const open = async (width, options = {}) => {
  const context = await browser.newContext({ viewport: { width, height: 900 }, ...options }), page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource|ERR_/.test(message.text())) errors.push(message.text()); });
  await context.route(/googletagmanager|googlesyndication/, route => route.fulfill({ body: '' }));
  await context.route('**/api/engagement', route => route.fulfill({ json: { views: 5, likes: 1 } }));
  page.ready = async path => { const response = await page.goto(origin + path); await page.waitForFunction(() => [...document.querySelectorAll('astro-island[client=load]')].every(island => !island.hasAttribute('ssr'))); return response; };
  return page;
};
try {
  // Every page family: one h1, no horizontal overflow, no hydration error.
  for (const width of [320, 390, 1366]) {
    const page = await open(width);
    for (const path of ['/', '/catalogo', '/celulares', '/produto/phone-0', '/comparar', '/comparar/phone-0-vs-phone-1', '/comunidade', '/mais-acessados', '/marcas', '/marca/marca', '/blog', '/blog/guia-0', '/blog/sobre', '/stories', '/sobre', '/contato', '/termos-de-uso', '/minha-conta', '/pagina-inexistente']) {
      const response = await page.ready(path);
      assert.equal(response.status(), path === '/pagina-inexistente' ? 404 : 200, path);
      assert.equal(await page.locator('h1').count(), 1, path + ' h1');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows at ${width}`);
    }
    await page.context().close();
  }
  // Content and purchase links exist without JavaScript.
  const plain = await open(1366, { javaScriptEnabled: false });
  await plain.goto(origin + '/produto/phone-0');
  assert.ok(await plain.locator('#ofertas-produto a[data-affiliate-link]').count() >= 3);
  await expect(plain.locator('#ficha-produto')).toContainText('6 polegadas');
  await plain.goto(origin + '/celulares');
  assert.equal(await plain.locator('.p-card').count(), 24);
  await plain.context().close();

  const page = await open(390);
  await page.ready('/');
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Mais comparados' })).toBeVisible();
  // Filters: search, price sheet, chips and address bar.
  await page.ready('/celulares');
  await page.getByRole('searchbox', { name: 'Buscar nos resultados' }).fill('Modelo 07');
  await expect(page.locator('.p-card')).toHaveCount(1);
  assert.match(page.url(), /q=Modelo\+07/);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page.locator('.p-card')).toHaveCount(24);
  await page.getByRole('button', { name: /Mostrar mais/ }).click();
  await expect(page.locator('.p-card')).toHaveCount(30);
  await page.getByRole('button', { name: 'Filtros' }).click();
  await page.getByRole('dialog').getByLabel('Preço máximo').fill('104');
  await expect(page.getByRole('dialog').getByRole('button', { name: /Ver 5 produtos/ })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /Ver 5 produtos/ }).click();
  await page.locator('.t-sort').click();
  await page.locator('.ant-select-item-option', { hasText: 'Maior preço' }).click();
  await expect(page).toHaveURL(/ordem=price-desc/);
  // Selection survives navigation and leads to the comparison.
  await page.ready('/celulares');
  await page.locator('.p-card button.compare').nth(0).click(); await page.locator('.p-card button.compare').nth(1).click();
  await page.ready('/blog');
  await expect(page.locator('[data-dock-link]')).toHaveAttribute('href', '/comparar/phone-0-vs-phone-1');
  // Builder.
  await page.evaluate(() => sessionStorage.clear()); await page.ready('/comparar');
  for (const [index, name] of [[1, 'Modelo 03'], [2, 'Modelo 04']]) { await page.getByRole('searchbox', { name: 'Buscar produto ' + index }).fill(name); await page.locator('.b-results button').first().click(); }
  await page.getByRole('link', { name: 'Comparar agora' }).click(); await page.waitForURL('**/comparar/phone-3-vs-phone-4');
  await page.ready('/comparar/phone-0-vs-phone-1');
  const all = await page.locator('.specs tbody tr:visible').count(); await page.getByLabel('Só diferenças').check();
  assert.ok(await page.locator('.specs tbody tr:visible').count() < all);
  // Product: zoom, chart and reactions.
  await page.ready('/produto/phone-0');
  await page.getByRole('button', { name: /Ampliar imagem/ }).click(); await expect(page.locator('.photo-big')).toBeVisible(); await page.keyboard.press('Escape');
  const chart = page.getByRole('slider', { name: /Histórico/ }); await chart.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => !document.querySelector('#historico-produto astro-island')?.hasAttribute('ssr'));
  const last = await chart.getAttribute('aria-valuetext'); await chart.press('Home'); assert.notEqual(await chart.getAttribute('aria-valuetext'), last);
  await page.getByText('1 ano', { exact: true }).click(); await expect(chart).toBeVisible();
  await page.locator('#avaliacoes-produto').scrollIntoViewIfNeeded(); await expect(page.locator('.engage-views')).toContainText('5 visitas');
  assert.deepEqual(errors, []);
  console.log('React interface: 19 pages at 320/390/1366, no-JS content, menu, filters, selection, builder, comparison, zoom and chart passed.');
} finally { await browser.close(); await preview.close(); }
