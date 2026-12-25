import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const origin = new URL(process.env.TEST_ADMIN_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
const browser = await chromium.launch({ executablePath: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(existsSync), headless: true, args: ['--renderer-process-limit=2'] });
try {
  const context = await browser.newContext();
  await context.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  await context.addCookies([{ name: 'session', value: process.env.TEST_ADMIN_COOKIE, url: origin.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  assert.equal((await page.goto(`${origin.origin}/painel/blog/guia-de-fixture/editar`)).status(), 200);
  await page.locator('.rich .ce-block').first().waitFor();
  await page.getByRole('tab', { name: 'Conteúdo', exact: true }).click();
  await page.locator('[name=title]').fill('Guia revisado no navegador');
  await page.getByRole('tab', { name: 'Publicação', exact: true }).click();
  await page.getByText('Publicado', { exact: true }).click();
  let saved = page.waitForResponse(r => r.url().endsWith('/servicos/blog') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Salvar artigo', exact: true }).click();
  assert.equal((await saved).status(), 400, 'unreviewed article cannot be published');
  await page.getByRole('checkbox', { name: /^Revisei/ }).check();
  saved = page.waitForResponse(r => r.url().endsWith('/servicos/blog') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Salvar artigo', exact: true }).click();
  assert.equal((await saved).status(), 200);
  await page.getByText('Artigo salvo.').first().waitFor();
  await page.reload();
  await page.locator('.rich .ce-block').first().waitFor();
  assert.equal(await page.locator('[name=title]').inputValue(), 'Guia revisado no navegador');
  await page.getByRole('tab', { name: 'Publicação', exact: true }).click();
  assert.equal(await page.getByRole('radio', { name: 'Publicado' }).isChecked(), true);

  assert.equal((await page.goto(`${origin.origin}/painel/stories/story-de-fixture/editar`)).status(), 200);
  await page.locator('[name=posterUrl]').waitFor();
  await page.getByText('Publicado', { exact: true }).click();
  saved = page.waitForResponse(r => r.url().endsWith('/servicos/stories') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Salvar story', exact: true }).click();
  assert.equal((await saved).status(), 400, 'unreviewed story cannot be published');
  await page.getByRole('checkbox', { name: /^Revisei/ }).check();
  saved = page.waitForResponse(r => r.url().endsWith('/servicos/stories') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Salvar story', exact: true }).click();
  assert.equal((await saved).status(), 200);
  await page.getByText('Story salvo e publicado.').first().waitFor();
  await page.reload();
  await page.locator('[name=posterUrl]').waitFor();
  assert.equal(await page.getByRole('radio', { name: 'Publicado' }).isChecked(), true);
  assert.equal(await page.getByRole('checkbox', { name: /^Revisei/ }).isChecked(), true);
  assert.deepEqual(errors, []);
  console.log('Browser: article and story review gates, publication and reload passed.');
} finally {
  await browser.close();
}
