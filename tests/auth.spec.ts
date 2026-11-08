import { test, expect } from '@playwright/test';

test('login por sessão confirma popup, mantém acesso ao recarregar e encerra a sessão', async ({ page, context }) => {
  let signedIn = false;
  const errors: string[] = [], firebaseAuthRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com/.test(request.url())) firebaseAuthRequests.push(request.url());
  });
  // All authenticated browser traffic is intercepted; no real identity or write is used.
  await context.route('**/api/auth/session', async route => {
    if (route.request().method() === 'DELETE') signedIn = false;
    await route.fulfill({ json: { enabled: true, user: signedIn ? { uid: 'preserved-uid', email: 'reader@example.test', displayName: 'Leitor', photoURL: null } : null } });
  });
  await context.route('**/api/auth/google', async route => {
    signedIn = true;
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ contentType: 'text/html', body: `<script>window.opener.postMessage({type:"comparacel-google-login",ok:true},${JSON.stringify(origin)});window.close();</script>` });
  });
  await context.route('**/api/admin/**', async route => {
    expect(route.request().headers().authorization).toBeUndefined();
    await route.fulfill({ status: 403, json: { error: 'Sua conta não tem permissão para este módulo.' } });
  });
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Seu catálogo, em um só lugar.' })).toBeVisible();
  await page.getByRole('button', { name: 'Entrar com Google', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Acesso restrito.' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Acesso restrito.' })).toBeVisible();
  await page.getByRole('button', { name: 'Usar outra conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Seu catálogo, em um só lugar.' })).toBeVisible();
  expect(signedIn).toBe(false);
  expect(errors).toEqual([]);
  expect(firebaseAuthRequests).toEqual([]);
});
