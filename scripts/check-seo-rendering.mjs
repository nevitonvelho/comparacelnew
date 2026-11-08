import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {load} from 'cheerio';
import {chromium} from 'playwright-core';
const origin=process.env.SEO_CHECK_ORIGIN || 'http://127.0.0.1:3109';
const publicOrigin='https://comparacel.com.br';
const output=process.env.SEO_CHECK_OUTPUT || '/tmp/comparacel-seo-rendering';
await mkdir(output,{recursive:true});
const results=[];
async function read(path,{status=200,redirect='follow'}={}){
 const start=Date.now();let response=await fetch(new URL(path,origin),{redirect:'manual',signal:AbortSignal.timeout(180000)});
 for(let hops=0;redirect==='follow' && [301,302,307,308].includes(response.status) && hops<8;hops++){
   const target=new URL(response.headers.get('location'),origin);
   assert([new URL(origin).origin,publicOrigin].includes(target.origin),'unexpected redirect host');
   // Keep validation on the compiled version under test, including canonical
   // redirects which deliberately point to the public domain in production.
   response=await fetch(new URL(target.pathname+target.search,origin),{redirect:'manual',signal:AbortSignal.timeout(180000)});
 }
 const html=await response.text(),$=load(html);
 assert.equal(response.status,status,path);
 const result={path,status:response.status,bytes:Buffer.byteLength(html),ms:Date.now()-start,title:$('head > title').text(),h1:$('main h1').map((_,el)=>$(el).text()).get(),canonical:$('link[rel=canonical]').attr('href'),robots:$('meta[name=robots]').map((_,el)=>$(el).attr('content')).get()};
 results.push(result);await writeFile(`${output}/${results.length}.html`,html);
 return {response,html,$,result};
}
const catalog=await (await fetch(origin+'/api/catalog',{signal:AbortSignal.timeout(180000)})).json();assert(Array.isArray(catalog));
const category=await read('/celulares');assert(category.result.h1[0].includes('Comparar celulares'));assert.equal(category.result.canonical,publicOrigin+'/celulares');assert.equal(category.$('.product-card').length,Math.min(24,catalog.filter(p=>p.category==='celulares').length));assert(category.$('a[rel=next]').attr('href')?.includes('/pagina/2'));
const queryPage=await read('/celulares?page=2',{status:308,redirect:'manual'});assert.equal(new URL(queryPage.response.headers.get('location'),origin).pathname,'/celulares/pagina/2');
const page2=await read('/celulares/pagina/2');assert.equal(page2.result.canonical,publicOrigin+'/celulares/pagina/2');assert.notDeepEqual(category.$('.product-card h3').map((_,el)=>category.$(el).text()).get(),page2.$('.product-card h3').map((_,el)=>page2.$(el).text()).get());
await read('/celulares/pagina/999999',{status:404});
const product=catalog.find(p=>p.category==='celulares' && p.specCount>=5 && p.offers.length);
assert(product);const detail=await read('/produto/'+product.id);assert(detail.result.h1[0].includes(product.name));assert(detail.$('#ficha-produto dd').length>0);assert(detail.$('a[href^="https://"]').length>0);
const schemas=detail.$('script[type="application/ld+json"]').map((_,el)=>JSON.parse(detail.$(el).text())).get();const schema=schemas.find(s=>s['@type']==='Product');assert(schema);assert(!schema.aggregateRating);assert.equal(detail.result.canonical,schema.url);assert(schema.offers || detail.html.includes('Esta página reúne versões'));
const review=await read('/produto/apple-iphone-17e-de-256-gb-preto');assert(review.result.robots.some(value=>value.includes('noindex')));assert(review.html.includes('Identificação do produto em revisão'));assert(!review.$('script[type="application/ld+json"]').toArray().some(el=>JSON.parse(review.$(el).text())['@type']==='Product'));
const corrected=await read('/produto/celular-samsung-galaxy-a37-5g-128gb-6gb-ram-camera-50mp-preto');assert(!corrected.$('#ficha-produto').text().includes('196 Quilogramas'));assert(corrected.$('#ficha-produto').text().includes('valores divergentes'));
const sitemap=await read('/sitemap.xml');const xml=load(sitemap.html,{xmlMode:true}),urls=xml('loc').map((_,el)=>xml(el).text()).get();assert.equal(new Set(urls).size,urls.length);const pairUrl=urls.find(url=>url.includes('/comparar/'));assert(pairUrl);
const pairPath=new URL(pairUrl).pathname;const pair=await read(pairPath);assert(pair.result.h1[0].includes(' vs '));assert(pair.result.title.includes(' vs '));assert.equal(pair.result.canonical,pairUrl);assert(pair.$('.compare-spec-table tbody tr').length>0);assert(pair.html.includes('Diferenças verificáveis nas fichas'));assert(!pair.result.robots.some(value=>value.includes('noindex')));
const reversed=pairPath.slice('/comparar/'.length).split('-vs-').reverse().join('-vs-');const reverse=await read('/comparar/'+reversed,{status:308,redirect:'manual'});assert(new URL(reverse.response.headers.get('location'),origin).pathname===pairPath);
const invalid=await read('/produto/produto-inexistente-seo-check',{status:404});assert(invalid.result.robots.some(value=>value.includes('noindex')));
await read('/comparar/inexistente-a-vs-inexistente-b',{status:404});const categoryAlias=await read('/catalogo?categoria=celulares',{status:308,redirect:'manual'});assert.equal(new URL(categoryAlias.response.headers.get('location'),origin).pathname,'/celulares');const legacy=await read('/comparacoes',{status:308,redirect:'manual'});assert.equal(legacy.response.headers.get('location'),'/comunidade');const robots=await read('/robots.txt');assert(robots.html.includes('Allow: /'));assert(robots.html.includes('Disallow: /api/'));assert(robots.html.includes('Sitemap: '+publicOrigin+'/sitemap.xml'));
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.route(/https:\/\/(?:[^/]+\.)?(?:googletagmanager|google-analytics|doubleclick)\.(?:com|net)\//,route=>route.fulfill({status:204,body:''}));const errors=[];page.on('pageerror',error=>errors.push(error.message));let catalogRequests=0;page.on('request',request=>{if(new URL(request.url()).pathname==='/api/catalog')catalogRequests++;});await page.route('**/api/engagement',route=>route.fulfill({status:200,contentType:'application/json',body:'{"views":0,"likes":0}'}));
 await page.goto(new URL(new URL(detail.result.canonical).pathname,origin).href,{waitUntil:'domcontentloaded',timeout:120000});await page.waitForTimeout(3000);assert.equal(catalogRequests,0,'detail must not download the full catalog before interaction');assert(await page.locator('main h1').isVisible());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:output+'/product-mobile.png'});
 const loaded=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/catalog',{timeout:60000});await page.getByRole('button',{name:'Adicionar à comparação',exact:true}).click();await loaded;assert.equal(catalogRequests,1);await page.locator('.comparison-bar .bar-product').first().waitFor({timeout:30000});
 await page.goto(new URL(pairPath,origin).href,{waitUntil:'domcontentloaded',timeout:120000});await page.waitForTimeout(2000);await page.locator('.compare-spec-table').first().scrollIntoViewIfNeeded();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:output+'/comparison-mobile.png'});assert.deepEqual(errors,[]);
 const noJs=await browser.newContext({javaScriptEnabled:false});const plain=await noJs.newPage();await plain.goto(origin+'/celulares',{waitUntil:'load',timeout:120000});assert.equal(await plain.locator('.product-card').count(),24);assert(await plain.locator('main h1').isVisible());assert(await plain.locator('.product-card').first().isVisible());await plain.goto(new URL(new URL(detail.result.canonical).pathname,origin).href,{waitUntil:'load',timeout:120000});assert(await plain.locator('main h1').isVisible());assert(await plain.locator('#ficha-produto').isVisible());await plain.goto(new URL(pairPath,origin).href,{waitUntil:'load',timeout:120000});assert(await plain.locator('main h1').isVisible());assert(await plain.locator('.compare-spec-table').first().isVisible());await noJs.close();
}finally{await browser.close();}
await writeFile(output+'/results.json',JSON.stringify({catalogSize:catalog.length,results},null,2));console.log(JSON.stringify({checked:results.length,catalogSize:catalog.length,htmlAndBrowser:'passed',output}));
