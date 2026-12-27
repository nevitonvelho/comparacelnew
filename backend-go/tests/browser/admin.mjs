import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// Invoked only by the Go integration fixture, which owns the server, session,
// disposable PostgreSQL schema and real local TypeScript worker.
const origin = new URL(process.env.TEST_ADMIN_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
assert.ok(process.env.TEST_ADMIN_COOKIE);
const browser = await chromium.launch({ executablePath: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(existsSync), headless: true, args: ['--renderer-process-limit=2'] });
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
  // Messages are Ant Design toasts; each one is awaited until it leaves.
  const notice = (target, text) => target.locator('.ant-message-notice, .ant-message').getByText(text).first().waitFor();
  const choose = async (target, label, option) => {
    await target.getByLabel(label, { exact: true }).click();
    await target.locator('.ant-select-item-option').filter({ hasText: option }).first().click();
  };
  const seoTitle = async () => { await page.getByRole('tab', { name: 'SEO', exact: true }).click(); return page.locator('[name=metaTitle]').inputValue(); };
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(`${origin.origin}/painel/produtos/phone`);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => document.querySelector('[name=name]')?.value.includes('Galaxy S25'));
  assert.equal(await seoTitle(), 'Galaxy S25: compare ofertas');
  await page.getByRole('tab', { name: 'Dados', exact: true }).click();
  await page.locator('[name=description]').fill('Descrição salva pelo navegador');
  await page.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  await notice(page, 'Produto salvo.');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('[name=description]')?.value === 'Descrição salva pelo navegador');
  assert.equal(await seoTitle(), 'Galaxy S25: compare ofertas');

  // A second tab retains its old revision; a later save must reject it.
  const stale = await context.newPage();
  stale.on('pageerror', error => errors.push(error.message));
  await stale.goto(`${origin.origin}/painel/produtos/phone`);
  await stale.waitForFunction(() => document.querySelector('[name=description]')?.value === 'Descrição salva pelo navegador');
  const resaved = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/servicos/products/phone'));
  await page.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  assert.equal((await resaved).status(), 200);
  await stale.locator('[name=description]').fill('Edição antiga deve ser recusada');
  const conflict = stale.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/servicos/products/phone'));
  await stale.getByRole('button', { name: 'Salvar e atualizar catálogo' }).click();
  assert.equal((await conflict).status(), 409);
  await stale.locator('.ant-message-error, .ant-message-notice-error').first().waitFor();
  await stale.close();

  await page.goto(`${origin.origin}/painel/produtos/novo`);
  await page.locator('[name=name]').fill('Produto criado no navegador');
  await page.locator('[name=id]').fill('browser-product');
  await choose(page, 'Marca *', 'Samsung');
  await choose(page, 'Categoria *', 'Celulares');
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
  const pick = async option => { await review.getByRole('combobox').click(); await page.locator('.ant-select-item-option').filter({ hasText: option }).first().click(); };
  assert.equal(await review.getByRole('button', { name: 'Confirmar correspondência' }).isDisabled(), true, 'confirmation is required before sending');
  await pick('256GB Azul');
  await review.getByRole('checkbox').check();
  const invalidVariant = await review.evaluate(async form => {
    return (await fetch(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) })).status;
  });
  assert.equal(invalidVariant, 422, 'confirmation cannot override variant conflicts');
  review = page.locator(`form[action="${reviewPath}"]`);
  await pick('128GB Preto');
  await review.getByRole('button', { name: 'Confirmar correspondência' }).click();
  await page.waitForURL('**/painel/integracoes');
  await page.getByText('Correspondência confirmada. Repita a coleta para salvar a oferta neste produto.').waitFor();
  assert.equal(await page.locator(`form[action="${reviewPath}"]`).count(), 0);
  assert.deepEqual(errors, []);

  await page.goto(`${origin.origin}/painel/categorias`);
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Categoria do navegador');
  await dialog.getByLabel('URL').fill('categoria-navegador');
  const categoryCreated = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/servicos/categories'));
  await dialog.getByRole('button', { name: 'Cadastrar categoria' }).click();
  assert.equal((await categoryCreated).status(), 200);
  const order = page.getByLabel('Ordem de Categoria do navegador');
  await order.fill('7');
  await page.locator('[name=homeLimit]').fill('1');
  const categoryRow = page.locator('[data-category="categoria-navegador"]');
  await categoryRow.locator('.ant-table-row-expand-icon').click();
  await page.locator('[name="seoTitle-categoria-navegador"]').fill('Categoria do navegador: compare preços');
  await page.locator('[name="seoDescription-categoria-navegador"]').fill('Descrição para o Google.');
  const categoriesSaved = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/servicos/categories'));
  await page.getByRole('button', { name: 'Salvar categorias' }).click();
  assert.equal((await categoriesSaved).status(), 200);
  await notice(page, 'Categorias e home atualizadas.');
  await page.reload();
  assert.equal(await page.locator('[name=homeLimit]').inputValue(), '1');
  assert.equal(await order.inputValue(), '7');
  await categoryRow.locator('.ant-table-row-expand-icon').click();
  assert.equal(await page.locator('[name="seoTitle-categoria-navegador"]').inputValue(), 'Categoria do navegador: compare preços');
  assert.equal(await page.locator('[name="seoDescription-categoria-navegador"]').inputValue(), 'Descrição para o Google.');

  // Every screen opens from the menu and by address, without script errors or sideways scrolling.
  for (const width of [1366, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['', '/produtos', '/produtos/phone', '/precos', '/seo', '/extensao', '/importar', '/integracoes', '/categorias', '/marcas', '/lojas', '/atividade', '/usuarios']) {
      assert.equal((await page.goto(`${origin.origin}/painel${path}`)).status(), 200);
      await page.locator('#conteudo h1').first().waitFor();
      await page.waitForLoadState('networkidle');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows at ${width}px`);
      assert.equal(await page.getByText('Esta tela não abriu').count(), 0, path);
    }
  }
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(`${origin.origin}/painel`);
  for (const name of ['Produtos', 'Marcas', 'Usuários e acessos']) {
    await page.locator('aside').getByRole('link', { name, exact: true }).click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
  }
  assert.deepEqual(errors, []);

  // Unsaved work is never dropped silently.
  await page.goto(`${origin.origin}/painel/produtos/phone`);
  await page.locator('[name=name]').fill('Não deve ser salvo');
  await page.locator('aside').getByRole('link', { name: 'Marcas', exact: true }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  assert.equal(await page.locator('[name=name]').inputValue(), 'Não deve ser salvo');
  await page.locator('aside').getByRole('link', { name: 'Marcas', exact: true }).click();
  await page.getByRole('button', { name: 'Sair mesmo assim' }).click();
  await page.waitForURL('**/painel/marcas');

  // A second tab left open notices the logout when it is used again.
  const other = await context.newPage();
  await other.goto(`${origin.origin}/painel/marcas`);
  await other.locator('#conteudo h1').first().waitFor();
  await page.getByRole('button', { name: 'Minha conta' }).click();
  await page.getByRole('menuitem', { name: 'Sair', exact: true }).click();
  await page.waitForURL('**/painel/entrar?manual=1');
  await other.waitForTimeout(1600);
  await other.evaluate(() => { dispatchEvent(new Event('focus')); });
  await other.waitForURL('**/painel/entrar');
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
