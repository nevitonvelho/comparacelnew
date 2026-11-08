import { test, expect } from '@playwright/test';

test('Awin gera links, preserva outras ofertas e importa somente rascunhos com revisão', async ({ page }) => {
  const submitted: Record<string, unknown>[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const base = { id: 'modelo', revision: 0, name: 'Modelo cadastrado', description: 'Editorial preservado', brandId: 'marca', category: 'celulares', imageUrl: '', isActive: true, overallScore: 8, metaTitle: '', metaDescription: '', specs: [], offers: [{ id: 'other', storeId: 'amazon', price: 120, available: true, url: 'https://amazon.com.br/dp/B000000001' }], highlights: [] };
  const products = [base];
  const fresh = new Date().toISOString(), stale = '2026-01-01T00:00:00Z';
  const feeds = [{ id: '46967', advertiserId: 17729, name: 'KaBuM', productCount: 1, updatedAt: fresh, fresh: true }, { id: '100096', advertiserId: 108626, name: 'Arno antigo', productCount: 1, updatedAt: stale, fresh: false }];
  const destination = 'https://www.kabum.com.br/produto/123/modelo';
  const affiliate = `https://www.awin1.com/cread.php?awinmid=17729&awinaffid=1566116&ued=${encodeURIComponent(destination)}`;
  const row = { id: '123456', name: 'Modelo do feed', brand: 'Marca', description: 'Descrição do catálogo', productUrl: destination, affiliateUrl: affiliate, imageUrl: '', price: 100, inStock: true, ean: '0012345678901', mpn: 'M1' };
  await page.route('**/api/auth/session', route => route.fulfill({ json: { enabled: true, user: { uid: 'fixture', displayName: 'Administrador', email: 'fixture@example.test', photoURL: null } } }));
  await page.route('**/api/admin/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (path.endsWith('/session')) return route.fulfill({ json: { access: { role: 'administrator', permissions: ['products.view', 'products.create', 'products.edit', 'stores.manage', 'import.manage'] } } });
    if (path.endsWith('/products')) return route.fulfill({ json: { products, brands: [{ id: 'marca', name: 'Marca', slug: 'marca' }], stores: [{ id: 'kabum', name: 'KaBuM', slug: 'kabum' }, { id: 'amazon', name: 'Amazon', slug: 'amazon' }], categories: [{ id: 'celulares', name: 'Celulares' }], homeLimit: 10 } });
    if (path.endsWith('/dashboard')) return route.fulfill({ json: { users: 1, total: 1, active: 1, noImage: 0, noPrice: 0, productViews: 0, comparisonViews: 0, reactions: 0, offers: 1, audit: [] } });
    if (path.endsWith('/awin') && request.method() === 'GET') return route.fulfill({ json: { configured: true, publisherId: '1566116', programmes: [{ id: 17729, name: 'KaBuM', currency: 'BRL', website: 'https://www.kabum.com.br/', domains: ['kabum.com.br', '*.kabum.com.br'], storeId: 'kabum' }] } });
    if (path.endsWith('/awin/feed') && request.method() === 'GET') return route.fulfill({ json: { configured: true, feeds, products: url.searchParams.has('feedId') ? [row] : [], total: url.searchParams.has('feedId') ? 1 : 0, page: url.searchParams.has('feedId') ? 1 : undefined } });
    if (path.endsWith('/awin') && request.method() === 'POST') {
      const body = request.postDataJSON(); submitted.push(body);
      if (body.action === 'link') return route.fulfill({ json: { advertiserId: 17729, destinationUrl: destination, url: affiliate } });
      if (body.action === 'offer') { expect(body.confirmed).toBe(true); expect(body.price).toBe(99.9); products[0] = { ...base, revision: 1 }; return route.fulfill({ json: { product: products[0] } }); }
    }
    if (path.endsWith('/awin/feed') && request.method() === 'POST') {
      const body = request.postDataJSON(); submitted.push(body); expect(body.action).toBe('draft'); expect(body.confirmed).toBe(true);
      return route.fulfill({ json: { product: { ...base, id: 'rascunho', isActive: false }, created: true, warnings: [] } });
    }
    return route.fulfill({ status: 400, json: { error: 'Operação não simulada.' } });
  });
  await page.goto('/admin?secao=integrations');
  await expect(page.getByRole('heading', { name: 'Integrações', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'URL do produto na loja', exact: true }).fill(destination);
  await page.getByRole('button', { name: 'Gerar link Awin', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Link de afiliado Awin', exact: true })).toHaveValue(affiliate);
  await page.getByRole('combobox', { name: 'Produto do catálogo', exact: true }).fill('Modelo');
  await page.getByRole('option', { name: 'Modelo cadastrado', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Preço atual do anúncio (R$)', exact: true }).fill('99.90');
  await page.getByRole('checkbox', { name: 'Conferi que o anúncio é do mesmo produto e da mesma variante.' }).check();
  await page.getByRole('button', { name: 'Salvar oferta Awin', exact: true }).click();
  await expect(page.getByText('Oferta Awin adicionada. As demais ofertas foram preservadas.')).toBeVisible();
  expect(submitted.find(item => item.action === 'offer')).toMatchObject({ productId: 'modelo', revision: 0, price: 99.9 });
  await page.getByRole('textbox', { name: 'Buscar no feed', exact: true }).fill('Modelo');
  await page.getByRole('button', { name: 'Consultar catálogo', exact: true }).click();
  await page.getByRole('button', { name: 'Selecionar anúncio 123456', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Conferi o anúncio, a condição, a variante e a disponibilidade na loja.' }).check();
  await page.getByRole('button', { name: 'Criar rascunho do feed', exact: true }).click();
  await expect(page.getByText(/Rascunho criado\. Confira a ficha antes de ativar no site\./)).toBeVisible();
  expect(submitted.find(item => item.action === 'draft')).toMatchObject({ feedId: '46967', expectedPrice: 100, feedVersion: fresh, category: 'celulares' });
  await page.getByRole('combobox', { name: 'Catálogo Awin', exact: true }).click();
  await page.getByRole('option', { name: 'Arno antigo · 1 produtos', exact: true }).click();
  await expect(page.getByText(/Feed desatualizado:/)).toBeVisible();
  await page.getByRole('button', { name: 'Consultar catálogo', exact: true }).click();
  await page.getByRole('button', { name: 'Selecionar anúncio 123456', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Adicionar oferta do feed', exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/awin-integration-mobile.png', fullPage: true });
  expect(errors).toEqual([]);
});
