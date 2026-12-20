import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';

const publicOrigin=process.env.INTEGRATIONS_ACCEPTANCE_URL;
const preview=publicOrigin?null:await startPreview({production:true});
const origin=publicOrigin||'http://127.0.0.1:14321';
const output=new URL(publicOrigin?'../../reports/integrations-production/':'../../reports/integrations/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args.filter(arg=>arg!=='--disable-web-security')});
const checks=[],errors=[],requests=[];
try{
 const page=await browser.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 // These stubs prove execution of both loaders without sending test conversions.
 await page.route('https://www.googletagmanager.com/**',async route=>{requests.push(route.request().url());await route.fulfill({contentType:'application/javascript',body:'window.__integrationGtmLoads=(window.__integrationGtmLoads||0)+1;'});});
 await page.route('https://pagead2.googlesyndication.com/**',async route=>{requests.push(route.request().url());await route.fulfill({contentType:'application/javascript',body:'window.__integrationAdsenseLoads=(window.__integrationAdsenseLoads||0)+1;'});});
 await page.route('**/api/engagement',route=>route.fulfill({json:{views:0,likes:0}}));
 await page.route('**/api/product-metrics',route=>route.fulfill({json:{products:{}}}));
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 const productPath=publicOrigin?await page.locator('a[href^="/produto/"]').first().getAttribute('href'):'/produto/phone-0';
 const paths=publicOrigin?['/','/catalogo',productPath,'/blog']:['/','/catalogo?q=Modelo','/produto/phone-0','/comparar/phone-0-vs-phone-1','/blog/guia-0'];
 async function events(event){return page.evaluate(name=>(window.dataLayer||[]).filter(item=>item.event===name),event);}
 for(const path of paths){
  const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});assert.equal(response.status(),200,path);
  // Islands marked client:visible hydrate only when scrolled to; the others must be ready.
  await page.waitForFunction(()=>[...document.querySelectorAll('astro-island[client=load]')].every(island=>!island.hasAttribute('ssr')));
  await page.waitForFunction(()=>window.__integrationGtmLoads===1&&window.__integrationAdsenseLoads===1);
  await expect(page.locator('#google-tag-manager')).toHaveCount(1);
  await expect(page.locator('script[src*="googletagmanager.com/gtm.js"]')).toHaveCount(1);
  const adsense=page.locator('head script[src*="adsbygoogle.js"]');
  await expect(adsense).toHaveCount(1);assert.equal(await adsense.getAttribute('crossorigin'),'anonymous');assert.notEqual(await adsense.getAttribute('async'),null);
  assert.equal((await events('gtm.js')).length,1,path);
  assert.equal((await events('comparacel_page_view')).length,1,path);
  assert.equal((await events('comparacel_page_view'))[0].page_path,path);
  assert.equal((await events('comparacel_page_view'))[0].page_title,await page.title());
  if(path.includes('/produto/'))assert.equal((await events('product_view')).length,1);
  if(path.includes('/comparar/'))assert.equal((await events('comparison_view')).length,1);
  const link=page.locator('a[data-affiliate-link]').first();
  if(await link.count()){
   await link.scrollIntoViewIfNeeded();
   const offerId=await link.getAttribute('data-offer-id'),productId=await link.getAttribute('data-product-id'),merchant=await link.getAttribute('data-merchant'),position=await link.getAttribute('data-button-position'),url=await link.getAttribute('href');
   assert.ok(merchant&&position,path);
   await expect.poll(async()=> (await events('offer_view')).filter(item=>item.offer_id===offerId&&item.product_id===productId).length).toBe(1);
   await link.evaluate(element=>element.addEventListener('click',event=>event.preventDefault()));
   await link.click();
   const clicks=await events('affiliate_click');assert.equal(clicks.length,1);
   assert.equal(clicks[0].merchant,merchant);assert.equal(clicks[0].button_position,position);assert.equal(clicks[0].offer_id,offerId);
   // The click adds its event id (shared with the server-side conversion) and the page type.
   const clicked=new URL(await link.getAttribute('href'),origin);assert.ok(clicked.href.startsWith(origin+url));assert.match(clicked.searchParams.get('eid')||'',/^[0-9a-f-]{36}$/);
   assert.equal(clicks[0].url,undefined);assert.equal(clicks[0].email,undefined);
  }
  checks.push({path,gtm:1,adsense:1,pageViews:1,affiliateEvents:Boolean(await link.count())});
  console.log(JSON.stringify(checks.at(-1)));
 }
 // Parse SSR with scripting disabled to verify the real noscript fallback.
 const noScript=await browser.newPage({javaScriptEnabled:false});
 await noScript.route('https://www.googletagmanager.com/**',route=>route.fulfill({body:''}));
 await noScript.goto(origin+productPath,{waitUntil:'domcontentloaded'});
 assert.equal(await noScript.locator('body > noscript iframe').getAttribute('src'),'https://www.googletagmanager.com/ns.html?id=GTM-PN53J4BW');
 assert.match(await (await page.request.get(origin+'/ads.txt')).text(),/google\.com, pub-3752361675797235, DIRECT, f08c47fec0942fa0/);
 assert.deepEqual(errors,[]);
 await writeFile(new URL('validation.json',output),JSON.stringify({status:'passed',checks,requests,noscript:true,adsTxt:true,errors,externalProviders:'stubbed to avoid test conversions'},null,2));
}finally{await browser.close();if(preview)await preview.close();}
