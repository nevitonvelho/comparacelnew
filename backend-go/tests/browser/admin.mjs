import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// Invoked only by the Go integration fixture, which owns the server, session,
// disposable PostgreSQL schema and real local TypeScript worker.
const origin = new URL(process.env.TEST_ADMIN_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
assert.ok(process.env.TEST_ADMIN_COOKIE);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--renderer-process-limit=2'] });
try {
  const context = await browser.newContext();
  // Fail closed: no Google, affiliate or production requests in this test.
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin.origin) return route.continue();
    return route.abort();
  });
  await context.addCookies([{ name: 'session', value: process.env.TEST_ADMIN_COOKIE, url: origin.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(`${origin.origin}/painel/produtos/phone`);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => document.querySelector('[name=name]')?.value.includes('Galaxy S25'));
  assert.equal(await page.locator('[name=metaTitle]').inputValue(), 'Galaxy S25: compare ofertas');
  await page.locator('[name=description]').fill('Descrição salva pelo navegador');
  await page.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  await page.waitForFunction(() => document.querySelector('#message')?.textContent.includes('Produto salvo.'));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('[name=description]')?.value === 'Descrição salva pelo navegador');
  assert.equal(await page.locator('[name=metaTitle]').inputValue(), 'Galaxy S25: compare ofertas');

  // A second tab retains its old revision; a later save must reject it.
  const stale = await context.newPage();
  stale.on('pageerror', error => errors.push(error.message));
  await stale.goto(`${origin.origin}/painel/produtos/phone`);
  await stale.waitForFunction(() => document.querySelector('[name=description]')?.value === 'Descrição salva pelo navegador');
  await page.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  await page.waitForFunction(() => document.querySelector('#message')?.textContent.includes('Produto salvo.'));
  await stale.locator('[name=description]').fill('Edição antiga deve ser recusada');
  const conflict = stale.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/servicos/products/phone'));
  await stale.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  assert.equal((await conflict).status(), 409);
  await stale.waitForFunction(() => document.querySelector('#message')?.className === 'error');
  await stale.close();

  await page.goto(`${origin.origin}/painel/produtos/novo`);
  await page.locator('[name=name]').fill('Produto criado no navegador');
  await page.locator('[name=id]').fill('browser-product');
  await page.locator('[name=brandId]').selectOption('samsung');
  await page.locator('[name=category]').selectOption('celulares');
  await page.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  await page.waitForURL('**/painel/produtos/browser-product');
  await page.waitForFunction(() => document.querySelector('[name=name]')?.value === 'Produto criado no navegador');

  const reviewPath = `/painel/correspondencias/${'b'.repeat(64)}/aprovar`;
  await page.goto(`${origin.origin}/painel/integracoes`);
  let review = page.locator(`form[action="${reviewPath}"]`);
  const invalidForms = await page.evaluate(async path => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    const statuses = [];
    for (const fields of [{ _token: 'wrong', product_id: 'phone', confirmed: '1' }, { _token: token, product_id: 'phone' }]) {
      statuses.push((await fetch(path, { method: 'POST', body: new URLSearchParams(fields) })).status);
    }
    return statuses;
  }, reviewPath);
  assert.deepEqual(invalidForms, [419, 422], 'review requires CSRF and explicit confirmation');
  await review.locator('[name=product_id]').selectOption('different');
  await review.locator('[name=confirmed]').check();
  const invalidVariant = await review.evaluate(async form => {
    return (await fetch(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) })).status;
  });
  assert.equal(invalidVariant, 422, 'confirmation cannot override variant conflicts');
  review = page.locator(`form[action="${reviewPath}"]`);
  await review.locator('[name=product_id]').selectOption('phone');
  await review.locator('[name=confirmed]').check();
  await review.getByRole('button', { name: 'Confirmar correspondência' }).click();
  await page.waitForURL('**/painel/integracoes');
  await page.getByText('Correspondência confirmada. Repita a coleta para salvar a oferta neste produto.').waitFor();
  assert.equal(await page.locator(`form[action="${reviewPath}"]`).count(), 0);
  assert.deepEqual(errors, []);

  await page.goto(`${origin.origin}/painel/categorias`);
  await page.locator('#category-create [name=name]').fill('Categoria do navegador');
  await page.locator('#category-create [name=slug]').fill('categoria-navegador');
  const categoryCreated=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/servicos/categories'));
  await page.locator('#category-create button').click();
  assert.equal((await categoryCreated).status(),200);
  await page.waitForSelector('.category-row[data-id="categoria-navegador"]');
  await page.locator('#categories-home [name=homeLimit]').fill('1');
  await page.locator('.category-row[data-id="categoria-navegador"] [name=order]').fill('7');
  const categoriesSaved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/servicos/categories'));
  await page.locator('#categories-home button').click();
  assert.equal((await categoriesSaved).status(),200);
  await page.waitForFunction(()=>document.querySelector('#message')?.textContent.includes('Categorias e home atualizadas.'));
  await page.reload();
  assert.equal(await page.locator('#categories-home [name=homeLimit]').inputValue(),'1');
  assert.equal(await page.locator('.category-row[data-id="categoria-navegador"] [name=order]').inputValue(),'7');

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.waitForURL('**/painel/entrar');
  await page.goto(`${origin.origin}/painel/produtos/phone`);
  await page.waitForURL('**/painel/entrar');
  await context.close();
  const employee = await browser.newContext();
  await employee.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  await employee.addCookies([{ name: 'session', value: process.env.TEST_EMPLOYEE_COOKIE, url: origin.origin }]);
  const limited = await employee.newPage();
  limited.on('pageerror', error => errors.push(error.message));
  assert.equal((await limited.goto(`${origin.origin}/painel/produtos/phone`)).status(), 200);
  await limited.waitForFunction(() => document.querySelector('[name=name]')?.value.includes('Galaxy S25'));
  assert.equal(await limited.getByRole('button', { name: 'Salvar e atualizar catálogo' }).count(), 0);
  assert.equal(await limited.locator('nav a[href="/painel/usuarios"]').count(), 0);
  const deniedWrite = await limited.evaluate(async () => {
    const response = await fetch('/painel/servicos/products/phone', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': document.querySelector('meta[name=csrf-token]').content },
      body: JSON.stringify({ id: 'phone', name: 'Alteração sem permissão' }),
    });
    return response.status;
  });
  assert.equal(deniedWrite, 403, 'employee write must be denied by the actual service');
  assert.equal((await limited.goto(`${origin.origin}/painel/integracoes`)).status(), 200);
  assert.equal(await limited.getByRole('button', { name: 'Confirmar correspondência' }).count(), 0);
  const employeeReview = await limited.evaluate(async () => {
    const response = await fetch(`/painel/correspondencias/${'b'.repeat(64)}/aprovar`, {
      method: 'POST',
      body: new URLSearchParams({ _token: document.querySelector('meta[name=csrf-token]').content, product_id: 'phone', confirmed: '1' }),
    });
    return response.status;
  });
  assert.equal(employeeReview, 403);
  // Use this browser context's cookie jar to inspect denied JSON responses;
  // those endpoints are not HTML navigation destinations.
  assert.equal((await employee.request.get(`${origin.origin}/painel/usuarios`)).status(), 403);
  assert.equal((await employee.request.get(`${origin.origin}/painel/produtos/novo`)).status(), 403);
  await employee.close();

  assert.deepEqual(errors, []);
  console.log('Browser: products, stale revision, permissions, review confirmation, variant conflicts and logout passed.');
} finally {
  await browser.close();
}
