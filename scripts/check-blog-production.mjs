import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright-core';
import dns from 'node:dns';
import { isIP } from 'node:net';
const origin = process.env.BLOG_CHECK_ORIGIN || 'https://comparacel.com.br';
// Verify a new origin before recursive DNS caches have expired.
const address = process.env.BLOG_CHECK_ADDRESS;
if (address) {
  assert.equal(isIP(address), 4, 'BLOG_CHECK_ADDRESS must be an IPv4 address');
  const lookup = dns.lookup.bind(dns);
  const hostname = new URL(origin).hostname;
  dns.lookup = (host, options, callback) => {
    if (host !== hostname) return lookup(host, options, callback);
    if (typeof options === 'function') { callback = options; options = {}; }
    queueMicrotask(() => options?.all ? callback(null, [{ address, family: 4 }]) : callback(null, address, 4));
  };
}
const results = [];
async function check(path, status = 200, init) {
  const response = await fetch(`${origin}${path}`, { ...init, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  if (address) assert.equal(response.headers.get('server'), 'nginx', 'Check must reach the Hetzner Nginx origin');
  assert.equal(response.status, status, `${path}: expected ${status}, got ${response.status}`);
  results.push({ path, status: response.status });
  return response;
}
const catalog = await check('/api/catalog');
const products = await catalog.json();
assert(Array.isArray(products) && products.length > 0, 'The comparator catalog must remain available');
const blog = await check('/api/blog');
const { posts } = await blog.json();
assert(Array.isArray(posts));
await check('/api/admin/blog', 401);
await check('/api/admin/blog/generate', 401, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'import-keywords', keywordCsv: 'Keyword\nteste' }) });
const sitemap = await check('/blog/sitemap.xml');
assert.match(await sitemap.text(), /\/blog/);
const missingArticle = await check('/blog/artigo-inexistente-para-verificacao');
assert.match(await missingArticle.text(), /Guia não encontrado\./, 'An unknown article must show the blog not-found page');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', ...(address ? [`--host-resolver-rules=MAP ${new URL(origin).hostname} ${address}`] : [])] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(15000);
  const errors = [], failedAssets = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400 && /\/blog\/_next\//.test(response.url())) failedAssets.push({ url: response.url(), status: response.status() }); });
  await mkdir('test-results/blog-production', { recursive: true });
  const home = await page.goto(origin, { waitUntil: 'domcontentloaded' });
  assert.equal(home.status(), 200);
  if (address) assert.equal(home.headers().server, 'nginx', 'Browser must reach the Hetzner Nginx origin');
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  assert((await page.locator('.site-header .logo:visible img').getAttribute('src')).includes('comparacel-logo'));
  assert((await page.locator('meta[property="og:image"]').first().getAttribute('content')).includes('comparacel-social.png'));
  await page.locator('.material-site-header').waitFor();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'Categorias',exact:true}).click();
  await page.getByRole('menuitem',{name:'Todos os produtos',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/blog-production/site-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/blog-production/site-mobile.png' });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Site overflows on mobile');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/catalogo`, { waitUntil: 'domcontentloaded' });
  await page.locator('.product-card').first().waitFor();
  await page.getByRole('combobox', {name:'Ordenar',exact:true}).click();
  await page.getByRole('option', {name:'Menor preço',exact:true}).click();
  assert((await page.getByRole('combobox', {name:'Ordenar',exact:true}).innerText()).includes('Menor preço'));
  await page.screenshot({path:'test-results/blog-production/catalog-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'Catalog overflows on mobile');
  await page.screenshot({path:'test-results/blog-production/catalog-mobile.png'});
  await page.setViewportSize({width:1440,height:1000});
  const pair=products.filter(product=>product.category==='notebooks').slice(0,2);
  assert.equal(pair.length,2);
  await page.goto(`${origin}/produto/${pair[0].id}`,{waitUntil:'domcontentloaded'});
  await page.waitForLoadState('networkidle');
  await page.locator('.product-buy-panel').waitFor();
  assert((await page.locator('.product-buy-panel a[data-affiliate-link]').getAttribute('rel')).includes('sponsored'));
  const history=page.locator('#historico-produto');
  await history.getByRole('button',{name:'1 ano',exact:true}).click();
  assert.equal(await history.getByRole('button',{name:'1 ano',exact:true}).getAttribute('aria-pressed'),'true');
  await history.getByRole('button',{name:'40 dias',exact:true}).click();
  await history.getByRole('combobox',{name:'Visualização',exact:true}).click();
  await page.getByRole('option',{name:'Todas as capturas',exact:true}).click();
  await page.locator('.market-offers-list').screenshot({path:'test-results/blog-production/offers-desktop.png'});
  await history.screenshot({path:'test-results/blog-production/history-desktop.png'});
  for(const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Published product overflows at ${width}`);
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('#duvidas-produto').getByRole('button').first().click();
  assert.equal(await page.locator('#duvidas-produto').getByRole('button').first().getAttribute('aria-expanded'),'true');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/blog-production/product-desktop.png'});
  await page.goto(`${origin}/comparar/${pair.map(product=>product.id).sort().join('-vs-')}`,{waitUntil:'domcontentloaded'});
  await page.waitForLoadState('networkidle');
  await page.locator('.compare-product').first().waitFor();
  assert.equal(await page.locator('.compare-product').count(),2);
  await page.getByRole('switch',{name:'Mostrar só diferenças',exact:true}).check();
  assert.equal(await page.locator('.compare-spec-table tr:not(.different-row)').filter({has:page.locator('td')}).count(),0);
  await page.getByRole('switch',{name:'Mostrar só diferenças',exact:true}).uncheck();
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/blog-production/comparison-desktop.png'});
  for(const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Published comparison overflows at ${width}`);
    await page.screenshot({path:`test-results/blog-production/comparison-mobile-${width}.png`});
  }
  await page.setViewportSize({width:1440,height:1000});
  const response = await page.goto(`${origin}/blog`, { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200);
  await page.getByRole('heading', { name: 'Entenda as diferenças. Escolha com clareza.', exact: true }).waitFor();
  assert((await page.locator('header .logo img').getAttribute('src')).includes('comparacel-logo'));
  await page.screenshot({ path: 'test-results/blog-production/desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/blog-production/mobile.png', fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Blog overflows on mobile');
  await page.getByRole('navigation', { name: 'Navegação do blog' }).getByRole('link', { name: 'Sobre o blog e critérios editoriais', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Informação para uma escolha mais consciente.' }).waitFor();
  if (posts.length) {
    await page.goto(`${origin}/blog/${posts[0].slug}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { level: 1, name: posts[0].title }).waitFor();
  }
  assert.deepEqual(failedAssets, [], 'Blog assets must load through the main domain');
  assert.deepEqual(errors, [], 'Pages must not throw browser errors');
  const expectedLogo = createHash('sha256').update(await readFile('public/brand/comparacel-logo.webp')).digest('hex');
  const image = await check('/brand/comparacel-logo.webp');
  assert.equal(createHash('sha256').update(Buffer.from(await image.arrayBuffer())).digest('hex'), expectedLogo, 'Published logo must match the new brand asset');
  console.log(JSON.stringify({ origin, ...(address ? { address } : {}), checks: results, publishedPosts: posts.length, browser: 'desktop and mobile passed', screenshots: 'test-results/blog-production' }, null, 2));
} finally { await browser.close(); }
