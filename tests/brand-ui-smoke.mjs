import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const children = [];
function start(cwd, port) {
  const process = spawn(globalThis.process.execPath, ['frontend-astro/dist/server/entry.mjs'], { cwd, env: { ...globalThis.process.env, HOST: "127.0.0.1", PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  process.stdout.on('data', chunk => { logs += chunk; }); process.stderr.on('data', chunk => { logs += chunk; });
  children.push(process);
  return async function ready(path) {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (process.exitCode !== null) throw new Error(logs);
      try { const response = await fetch(`http://127.0.0.1:${port}${path}`); if (response.ok) return; } catch {}
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    throw new Error(`Server did not start: ${logs}`);
  };
}
function contrast(a, b) {
  const luminance = color => { const rgb = color.match(/[\d.]+/g).slice(0,3).map(Number).map(n => n/255).map(n => n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4); return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722; };
  const values = [luminance(a),luminance(b)].sort((x,y) => y-x); return (values[0]+.05)/(values[1]+.05);
}
let browser;
try {
  const mainReady = start('.', 3200);
  await mainReady('/');
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args:['--no-sandbox'] });
  const page = await browser.newPage({ viewport:{width:1440,height:1000} });
  page.setDefaultTimeout(20000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mkdir('test-results/brand', {recursive:true});
  const mainOrigin = 'http://127.0.0.1:3200';
  async function visit(origin, path, name) {
    const response = await page.goto(`${origin}${path}`, {waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200,path);
    await page.getByRole('heading', {level:1}).first().waitFor();
    const logo = page.locator('header .logo:visible img').first();
    await logo.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('header .logo img')].every(image => image.complete && image.naturalWidth > 0));
    assert((await logo.getAttribute('src')).includes('comparacel-logo'));
    await page.screenshot({path:`test-results/brand/${name}.png`});
  }
  await visit(mainOrigin,'/','site-desktop');
  await page.getByRole('button',{name:'Categorias',exact:true}).click();
  await page.getByRole('menuitem',{name:'Todos os produtos',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  const headerSearch=page.getByRole('search',{name:'Buscar no catálogo'});
  await headerSearch.getByRole('searchbox').fill('Samsung');
  await headerSearch.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.waitForURL('**/catalogo?q=Samsung');
  assert.equal(await page.getByRole('textbox',{name:'Buscar produto',exact:true}).inputValue(),'Samsung');
  await visit(mainOrigin,'/','site-desktop');
  const button = await page.locator('.hero-actions .primary').evaluate(element => ({color:getComputedStyle(element).color,background:getComputedStyle(element).backgroundColor}));
  assert(contrast(button.color,button.background)>=4.5,'Primary action must meet text contrast');
  await page.locator('.site-footer').screenshot({path:'test-results/brand/site-footer.png'});
  await visit(mainOrigin,'/catalogo','catalog-desktop');
  assert((await page.getByRole('textbox', {name:'Buscar produto'}).boundingBox()).height >= 32, 'Search field must retain input padding');
  await page.getByRole('combobox', {name:'Ordenar',exact:true}).click();
  await page.getByRole('option', {name:'Menor preço',exact:true}).click();
  assert((await page.getByRole('combobox', {name:'Ordenar',exact:true}).innerText()).includes('Menor preço'));
  await page.getByRole('textbox', {name:'Buscar produto'}).fill('produto-inexistente-teste-visual');
  await page.getByText('Nenhum produto encontrado. Tente outro nome ou filtro.').waitFor();
  await page.getByRole('textbox', {name:'Buscar produto'}).fill('');
  const firstCard = page.locator('.product-card').first();
  await firstCard.waitFor();
  assert((await firstCard.locator('.affiliate-cta').textContent()).startsWith('Ir à loja'));
  const compare = firstCard.getByRole('button', {name:'Comparar',exact:true});
  await compare.click();
  assert.equal(await firstCard.getByRole('button', {name:'Selecionado',exact:true}).getAttribute('aria-pressed'),'true');
  await firstCard.getByRole('button', {name:'Selecionado',exact:true}).click();
  assert((await firstCard.locator('.affiliate-cta').getAttribute('rel')).includes('sponsored'));
  assert((await page.locator('body').evaluate(el=>getComputedStyle(el).fontFamily)).toLowerCase().includes('roboto'));
  const products = await (await fetch(`${mainOrigin}/api/catalog`)).json();
  const candidates=products.filter(product=>product.category==='notebooks');
  const pair=candidates.length>=2?candidates.slice(0,2):products.filter(product=>product.category===products[0].category).slice(0,2);
  assert.equal(pair.length,2,'Catalog must provide a comparison pair');
  const productPath=`/produto/${pair[0].id}`;
  const comparisonPath=`/comparar/${pair.map(item=>item.id).sort().join('-vs-')}`;
  await visit(mainOrigin,productPath,'product-desktop');
  const affiliate=page.locator('.detail-purchase-actions a[data-affiliate-link]');
  assert((await affiliate.getAttribute('rel')).includes('sponsored'));
  const faq=page.locator('#duvidas-produto').getByRole('button').first();
  await faq.click();
  assert.equal(await faq.getAttribute('aria-expanded'),'true');
  const compareProduct=page.getByRole('button',{name:'Adicionar à comparação',exact:true});
  await compareProduct.click();
  await page.locator('.comparison-bar').waitFor();
  await page.getByRole('button',{name:'Remover da comparação',exact:true}).click();
  await visit(mainOrigin,'/comparar','compare-desktop');
  const category=page.getByRole('combobox',{name:'Categoria dos produtos',exact:true});
  await category.click();
  await page.getByRole('option',{name:'Notebooks',exact:true}).click();
  const firstSearch=page.getByRole('combobox',{name:'Buscar produto 1',exact:true});
  await firstSearch.fill(pair[0].name);
  await page.getByRole('option').filter({hasText:pair[0].name}).first().click();
  const secondSearch=page.getByRole('combobox',{name:'Buscar produto 2',exact:true});
  await secondSearch.fill(pair[1].name);
  await page.getByRole('option').filter({hasText:pair[1].name}).first().click();
  await page.locator('.compare-builder-footer').getByRole('link',{name:'Comparar produtos',exact:true}).click();
  await page.locator('.compare-product').first().waitFor();
  assert.equal(await page.locator('.compare-product').count(),2);
  const differences=page.getByRole('switch',{name:'Mostrar só diferenças',exact:true});
  await differences.check();
  assert.equal(await page.locator('.compare-spec-table tr:not(.different-row)').filter({has:page.locator('td')}).count(),0);
  await differences.uncheck();
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/brand/comparison-board-desktop.png'});
  await page.getByRole('combobox',{name:'Trocar produto 1',exact:true}).click();
  await page.getByRole('option').first().waitFor();
  await page.keyboard.press('Escape');
  await visit(mainOrigin,'/admin','admin-access-desktop');
  for(const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await visit(mainOrigin,'/',`site-mobile-${width}`);

    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Site overflow at ${width}`);
    await visit(mainOrigin,'/catalogo',`catalog-mobile-${width}`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Catalog overflow at ${width}`);
    await visit(mainOrigin,productPath,`product-mobile-${width}`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Product overflow at ${width}`);
    await visit(mainOrigin,comparisonPath,`comparison-board-mobile-${width}`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Comparison overflow at ${width}`);
    await page.locator('.compare-controls').scrollIntoViewIfNeeded();
    await page.screenshot({path:`test-results/brand/comparison-specs-mobile-${width}.png`});
    await visit(mainOrigin,'/comparar',`comparison-builder-mobile-${width}`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Builder overflow at ${width}`);
    await visit(mainOrigin,'/blog',`blog-mobile-${width}`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Blog overflow at ${width}`);
    const cta = await page.locator('.nav-cta').evaluate(element=>({color:getComputedStyle(element).color,background:getComputedStyle(element).backgroundColor}));
    assert(contrast(cta.color,cta.background)>=4.5,'Blog action must meet text contrast');
  }
  await page.setViewportSize({width:1440,height:1000});
  await visit(mainOrigin,'/blog','blog-desktop');
  assert.equal(await page.locator('header.material-site-header').count(),1);
  await page.locator('.site-footer').screenshot({path:'test-results/brand/blog-footer.png'});
  for(const asset of ['/icon.svg','/apple-icon.png','/favicon.ico','/brand/comparacel-social-2026-11.png']) {
    assert.equal((await fetch(`${mainOrigin}${asset}`)).status,200,asset);
  }
  assert.deepEqual(errors,[]);
  console.log('Brand identity: site/catalog/product/comparator/admin/blog, logos, favicons, desktop, 390px, 320px and CTA contrast passed.');
} finally {
  if(browser) await browser.close();
  for(const child of children) child.kill('SIGTERM');
}
