import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:3101';
let app, browser, logs = '';
try {
  app = spawn(process.execPath, ['frontend-astro/dist/server/entry.mjs'], { cwd: new URL('../', import.meta.url), env: {...process.env, HOST: "127.0.0.1", PORT: "3101"}, stdio: ['ignore', 'pipe', 'pipe'] });
  app.stdout.on('data', chunk => { logs += chunk; }); app.stderr.on('data', chunk => { logs += chunk; });
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 20000;
    const timer = setInterval(async () => {
      try { if ((await fetch(`${origin}/blog/sobre`)).ok) { clearInterval(timer); resolve(); } }
      catch { if (Date.now() >= deadline) { clearInterval(timer); reject(new Error(logs || 'Main Next app did not start')); } }
    }, 200);
  });
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mkdir('test-results/blog', { recursive: true });
  const home = await page.goto(`${origin}/blog`, { waitUntil: 'networkidle' });
  assert.equal(home.status(), 200);
  await page.getByRole('heading', { name: 'Entenda as diferenças. Escolha com clareza.' }).waitFor();
  assert.equal(await page.locator('header.material-site-header').count(), 1);
  assert.equal(await page.locator('footer.site-footer').count(), 1);
  const theme = await page.locator('.blog-content').evaluate(element => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, siteBackground: style.getPropertyValue('--soft').trim(), brand: style.getPropertyValue('--blue').trim(), siteBrand: style.getPropertyValue('--brand-blue').trim() };
  });
  assert.equal(theme.brand, theme.siteBrand, 'Blog must use the current site brand token.');
  assert.equal(theme.background, 'rgb(245, 247, 251)', 'Blog must use the shared page surface.');
  const headerElement = await page.locator('header.material-site-header').elementHandle();
  await page.screenshot({ path: 'test-results/blog/home-desktop.png', fullPage: true });
  await page.getByRole('navigation', { name: 'Navegação do blog' }).getByRole('link', { name: 'Sobre o blog e critérios editoriais', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Informação para uma escolha mais consciente.' }).waitFor();
  assert.equal(await headerElement.evaluate(element => element.isConnected && element === document.querySelector('header.material-site-header')), true, 'Blog navigation must preserve the shared site header.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/blog`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: 'test-results/blog/home-mobile.png', fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Blog must not overflow on mobile.');
  for (const width of [360, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Blog must not overflow at ${width}px.`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const articleLink = page.locator('.featured-lead h2 a').first();
  if (await articleLink.count()) {
    const articlePath = await articleLink.getAttribute('href');
    await page.goto(`${origin}${articlePath}`, { waitUntil: 'domcontentloaded' });
    await page.locator('.article-body').waitFor();
    assert.equal(await page.locator('header.material-site-header').count(), 1);
    await page.screenshot({ path: 'test-results/blog/article-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Article must not overflow on mobile.');
    await page.screenshot({ path: 'test-results/blog/article-mobile.png', fullPage: true });
  }
  assert.deepEqual(errors, []);
  console.log('Blog route, shared site chrome, editorial criteria page and mobile layout: passed.');
} finally {
  if (browser) await browser.close();
  if (app) app.kill('SIGTERM');
}
