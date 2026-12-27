import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { load } from 'cheerio';
import { chromium } from '@playwright/test';
import packaged from '@sparticuz/chromium';
import { startPreview } from './preview.mjs';

test('all existing public page families preserve SSR, SEO paths, redirects and API transport',async()=>{
  const preview=await startPreview();
  const {get}=preview;
  const html=async path=>{const response=await get(path);assert.equal(response.status,200,`${path}\n${preview.logs()}`);return load(await response.text());};
  try {
    assert.deepEqual(Buffer.from(await (await get('/brand/comparacel-logo.png')).arrayBuffer()), await readFile(new URL('../../public/brand/comparacel-logo.png', import.meta.url)));
    const routes=['/','/catalogo','/celulares','/celulares/pagina/2','/marcas','/marca/marca','/comparar','/comparar/phone-0-vs-phone-1','/produto/phone-0','/comunidade','/mais-acessados','/minha-conta','/sobre','/contato','/politica-de-privacidade','/politica-de-cookies','/termos-de-uso','/transparencia','/blog','/blog?pagina=2','/blog/sobre','/blog/guia-0','/stories'];
    for(const path of routes){const $=await html(path);if(path === '/minha-conta') assert.equal($('main [role="status"][aria-busy="true"]').length,1,path); else assert.equal($('h1').length,1,path);assert.ok($('title').text(),path);assert.ok($('meta[name="description"]').attr('content'),path);assert.equal($('meta[name="robots"]').attr('content'),'noindex, nofollow',path);assert.ok($('main#conteudo').length,path);assert.match($('link[rel="canonical"]').attr('href'),/^https:\/\/comparacel.com.br\//,path);}
    // SSR alone cannot detect broken islands, hooks, or account session loading.
    for (const path of ['/', '/catalogo', '/produto/phone-0', '/sobre']) {
      const $ = await html(path);
      const logos = $('header img[src*="comparacel"], footer img[src*="comparacel"]');
      assert.ok(logos.length >= 2, path);
      assert.equal($('header img[src*="comparacel"]').attr('src'), '/brand/comparacel-horizontal-claro.svg', path);
      assert.equal($('footer img[src*="comparacel"]').attr('src'), '/brand/comparacel-horizontal-escuro.svg', path);
    }
    const browser = await chromium.launch({ executablePath: await packaged.executablePath(), headless: true, args: packaged.args.filter(arg => arg !== '--disable-web-security') });
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => { errors.push(error.message); console.error('Browser error:',error.message); });
      page.on('console', message => { if (message.type() === 'error' && /hydrat|react error|invalid hook/i.test(message.text())) errors.push(message.text()); });
      await page.goto('http://127.0.0.1:14321/');
      await page.locator('#featured-products').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !document.querySelector('#featured-products').closest('astro-island').hasAttribute('ssr'));
      for (const index of [0, 1]) { await page.locator('#featured-products button.compare').nth(index).click(); }
      const comparisonLink = page.locator('[data-dock-link]');
      assert.match(await comparisonLink.getAttribute('href'), /^\/comparar\//);
      assert.equal(await comparisonLink.evaluate(link => new URL(link.href).origin), 'http://127.0.0.1:14321');
      await comparisonLink.click();
      await page.locator('main h1').waitFor();
      assert.equal(new URL(page.url()).origin, 'http://127.0.0.1:14321');
      for (const path of ['/catalogo', '/produto/phone-0', '/comparar/phone-0-vs-phone-1', '/comunidade', '/mais-acessados', '/minha-conta', '/blog/guia-0', '/stories', '/sobre']) {
        await page.goto(`http://127.0.0.1:14321${path}`);
        await page.waitForFunction(() => [...document.querySelectorAll('astro-island[client=load]')].every(island => !island.hasAttribute('ssr')));
        await page.locator('main h1').waitFor();
        assert.equal(await page.locator('.site-header').count(),1,path);
        assert.equal(await page.locator('.site-footer').count(),1,path);
        assert.match(await page.locator('body').evaluate(el=>getComputedStyle(el).fontFamily),/Inter/,path);
        const heading=await page.locator('main h1').boundingBox();
        const header=await page.locator('.site-header').boundingBox();
        assert.ok(heading.y>=header.y+header.height,path+': heading behind header');
      }
      await page.goto('http://127.0.0.1:14321/catalogo');
      const search = page.getByRole('searchbox', { name: 'Buscar nos resultados' });
      await search.fill('Modelo 29');
      await page.waitForFunction(() => document.querySelectorAll('.p-card').length === 1);
      assert.match(await page.locator('.p-card').innerText(), /Modelo 29/);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
    const popular=await html('/mais-acessados');assert.equal(popular('.p-card').length,4);assert.match(popular.text(),/40 visitas/);
    const category=await html('/celulares');assert.equal(category('main nav[aria-label="Páginas da categoria"]').length,1);assert.match(category('main').text(),/Como comparar celulares/);assert.equal(category('.p-card').length,24);assert.match(category('.summary').text(),/30\s*produtos/);
    assert.match(category('main').text(),/Perguntas frequentes/);const second=await html('/celulares/pagina/2');assert.doesNotMatch(second('main').text(),/Perguntas frequentes/);assert.equal(second('.p-card').length,6);assert.equal(second('link[rel="canonical"]').attr('href'),'https://comparacel.com.br/celulares/pagina/2');
    const search=await html('/catalogo?q=modelo+29');assert.equal(search('.p-card').length,1);assert.match(search('.p-card').text(),/Modelo 29/);
    const redirects=[['/celulares/pagina/1','/celulares',308],['/catalogo?categoria=celulares','/celulares',308],['/comparar/phone-1-vs-phone-0','/comparar/phone-0-vs-phone-1',308],['/comunidade/antigo','/comunidade',307],['/perfil/usuario','/comunidade',307],['/admin','/',307],['/blog/','/blog',308]];
    for(const[path,target,status]of redirects){const response=await get(path,{redirect:'manual'});assert.equal(response.status,status,path);assert.equal(response.headers.get('location'),target,path);}
    for(const path of ['/categoria-inexistente','/celulares/pagina/3','/celulares/pagina/abc','/marca/inexistente','/produto/inexistente','/comparar/phone-0-vs-phone-0','/blog/ausente','/blog?pagina=3','/stories/ausente']) assert.equal((await get(path)).status,404,path);
    const product=await html('/produto/phone-0');const schemas=product('script[type="application/ld+json"]').map((_,el)=>JSON.parse(product(el).text())).get();assert.ok(schemas.some(s=>s['@type']==='Product'&&s.offers['@type']==='AggregateOffer'));
    const catalog=await(await get('/api/catalog')).json();assert.equal(catalog.length,30);
    const modified=JSON.parse(await readFile(preview.fixture,'utf8'));modified[0].offers=[];modified[0].aliases=['modelo-antigo'];modified[1].identityReviewRequired=true;await writeFile(preview.fixture,JSON.stringify(modified));
    assert.equal((await html('/produto/phone-3'))('title').text(),'Celular Modelo 03: ficha técnica, preço e onde comprar hoje');
    const content=JSON.parse(await readFile(preview.contentFile,'utf8'));await writeFile(preview.contentFile,JSON.stringify({...content,categories:{homeLimit:11,categories:[{id:'celulares',name:'Celulares',order:0,showOnHome:true,seoTitle:'Celulares: compare modelos e preços',seoDescription:'Descrição da categoria escrita no painel.'}]}}));
    const authored=await html('/celulares');assert.equal(authored('title').text(),'Celulares: compare modelos e preços | Comparacel');assert.equal(authored('meta[name="description"]').attr('content'),'Descrição da categoria escrita no painel.');assert.doesNotMatch((await html('/celulares/pagina/2'))('title').text(),/compare modelos/);
    await writeFile(preview.contentFile,JSON.stringify(content));
    const from=await html('/produto/phone-2');assert.match(from('.buy-price').text(),/^a partir de R\$/);assert.match(from('.offers li').first().text(),/a partir de/);assert.doesNotMatch(from('.offers li').last().text(),/a partir de/);assert.doesNotMatch(from('.buy').text(),/a menos que/);assert.doesNotMatch(product('.buy').text(),/a partir de/);
    const noOffers=await html('/produto/phone-0');assert.match(noOffers.text(),/Sem ofertas/i);assert.match(noOffers.text(),/está sem oferta\?/);assert.doesNotMatch(noOffers.text(),/Onde conferir o preço/);assert.match(noOffers.text(),/6 polegadas/);assert.doesNotMatch(noOffers('script[type="application/ld+json"]').text(),/AggregateOffer/);
    const alias=await get('/produto/modelo-antigo',{redirect:'manual'});assert.equal(alias.status,308);assert.equal(alias.headers.get('location'),'/produto/phone-0');
    const review=await html('/produto/phone-1');assert.match(review.text(),/em revisão/);assert.doesNotMatch(review('script[type="application/ld+json"]').text(),/"@type":"Product"/);
    const article=await html('/blog/guia-0');assert.match(article.text(),/Como escolher seu modelo/);assert.match(article.text(),/Tela e bateria/);assert.match(article('script[type="application/ld+json"]').text(),/BlogPosting/);
    const story=await get('/stories/dicas-celular');assert.equal(story.status,200);assert.match(await story.text(),/amp-story/);assert.match(story.headers.get('x-robots-tag'),/noindex/);
    for(const path of ['/sitemap.xml','/blog/sitemap.xml','/stories/sitemap.xml']){const response=await get(path);assert.equal(response.status,200,path);const xml=load(await response.text(),{xmlMode:true});assert.ok(xml('urlset > url > loc').length,path);const urls=xml('loc').map((_,el)=>xml(el).text()).get();assert.equal(new Set(urls).size,urls.length,path);assert.ok(urls.every(url=>url.startsWith('https://comparacel.com.br/')),path);}
    assert.match(await(await get('/robots.txt')).text(),/Disallow: \//);
    assert.equal((await get('/api/internal/catalog-cache',{method:'POST'})).status,401);
    const login=await get('/api/auth/google',{redirect:'manual'});assert.equal(login.status,307);assert.match(login.headers.get('location'),/^https:\/\/accounts.google.com/);assert.equal(login.headers.getSetCookie().length,2);
    const write=await get('/api/data',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://comparacel.com.br'},body:'{"action":"set"}'});assert.equal(write.status,400);
    assert.equal((await get('/api/data',{method:'POST',headers:{Origin:'https://untrusted.test'},body:'{}'})).status,403);
    assert.equal((await get('/api/unknown')).status,404);
    const method=await get('/api/data');assert.equal(method.status,405);assert.match(method.headers.get('allow'),/POST/);
    const options=await get('/api/data',{method:'OPTIONS'});assert.equal(options.status,204);
    assert.equal((await get('/api/admin/products/%ZZ')).status,400);
    const head=await get('/api/auth/session',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');

    assert.doesNotMatch(preview.logs(),/Invalid hook call|Public page read failed/);
  }catch(error){console.error(preview.logs());throw error;}finally{await preview.close();}
});

test('popup session, favorites, saved comparisons and logout work through native Astro APIs', async () => {
  const preview = await startPreview({ authenticated: true });
  const browser = await chromium.launch({ executablePath: await packaged.executablePath(), headless: true, args: packaged.args.filter(arg => arg !== '--disable-web-security') });
  try {
    const page = await browser.newPage();
    // The native OAuth start is checked above. Replace only provider navigation;
    // the real Astro callback still sets the backend cookie and posts the result.
    await page.addInitScript(() => {
      const open = window.open.bind(window);
      window.open = (url, ...args) => open(url === '/api/auth/google' ? '/api/auth/google/callback?code=fixture&state=fixture' : url, ...args);
    });
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error('Browser error:',error.message); });
    await page.goto('http://127.0.0.1:14321/minha-conta');
    const login = page.getByRole('button', { name: 'Entrar com Google' }).last();
    await login.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent.includes('Entrar com Google') && !b.disabled));
    await login.click();
    await page.getByRole('heading', { name: 'Olá, Conta' }).waitFor();
    await page.goto('http://127.0.0.1:14321/produto/phone-0');
    await page.getByRole('button', { name: 'Favoritar produto', exact: true }).click();
    await page.getByRole('button', { name: 'Remover produto dos favoritos', exact: true }).waitFor();
    assert.ok(preview.documents.has('users/astro-test-user/likedProducts/phone-0'));
    await page.goto('http://127.0.0.1:14321/minha-conta?aba=favoritos');
    await page.locator('.saved').filter({ hasText: 'Modelo 00' }).waitFor();
    await page.getByRole('button', { name: 'Remover produto dos favoritos', exact: true }).click();
    await page.getByRole('heading', { name: 'Nada por aqui ainda' }).waitFor();
    assert.equal(preview.documents.has('users/astro-test-user/likedProducts/phone-0'), false);
    await page.goto('http://127.0.0.1:14321/comparar/phone-0-vs-phone-1');
    await page.getByRole('button', { name: 'Salvar comparação', exact: true }).click();
    await page.getByRole('button', { name: 'Remover comparação salva', exact: true }).waitFor();
    await page.goto('http://127.0.0.1:14321/minha-conta');
    await page.getByRole('link', { name: 'Abrir comparação' }).waitFor();
    await page.getByRole('button', { name: 'Remover comparação salva', exact: true }).click();
    await page.getByRole('heading', { name: 'Nada por aqui ainda' }).waitFor();
    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await page.getByRole('heading', { name: /Guarde seus favoritos/ }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: /Guarde seus favoritos/ }).waitFor();
    assert.deepEqual(errors, []);
    assert.equal(preview.documents.size, 0);
  } catch(error) { console.error(preview.logs(), preview.requests.map(r=>({url:r.url,method:r.method,body:r.body}))); throw error; } finally { await browser.close(); await preview.close(); }
});


test('production robots, canonical and social metadata preserve public indexing rules', async () => {
  const preview = await startPreview({ production: true });
  try {
    const read = async path => { const response=await preview.get(path); assert.equal(response.status,200,path); return load(await response.text()); };
    assert.match(await (await preview.get('/robots.txt')).text(), /Sitemap: https:\/\/comparacel.com.br\/sitemap.xml/);
    const catalog=await read('/catalogo');
    assert.equal(catalog('meta[name="robots"]').attr('content'),'index, follow');
    assert.equal(catalog('script[type="application/ld+json"]').map((_,el)=>JSON.parse(catalog(el).text())).get().filter(s=>s['@type']==='Organization').length,1);
    const search=await read('/catalogo?q=Modelo');
    assert.equal(search('meta[name="robots"]').attr('content'),'noindex, follow');
    const account=await read('/minha-conta');
    assert.equal(account('meta[name="robots"]').attr('content'),'noindex, nofollow');
    const article=await read('/blog/guia-0');
    assert.equal(article('meta[property="og:title"]').attr('content'),'Guia de compra 0');
    assert.equal(article('meta[property="og:type"]').attr('content'),'article');
    assert.equal(article('meta[property="og:image:alt"]').attr('content'),'Capa do guia');
    const pair=await read('/comparar/phone-0-vs-phone-1');
    assert.equal(pair('meta[property="og:image"]').attr('content'),'https://comparacel.com.br/brand/favicon.svg');
  } finally { await preview.close(); }
});
