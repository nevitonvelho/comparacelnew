import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {publicProductSlug,money} from '../../lib/product-model.ts';
import {purchaseOffers} from '../../lib/product-offers.ts';
import {startPreview} from './preview.mjs';
const source=process.env.PRODUCT_REFERENCE_FILE?JSON.parse(await readFile(process.env.PRODUCT_REFERENCE_FILE,'utf8')):null;
const dir=await mkdtemp(join(tmpdir(),'product-reference-'));
if(source)await writeFile(join(dir,'catalog.json'),JSON.stringify([source.product,...(source.alternatives||[])]));
const preview=await startPreview({catalogFile:source?join(dir,'catalog.json'):undefined});
if(source){const content=JSON.parse(await readFile(preview.contentFile,'utf8'));content.histories={[source.product.id]:source.history||[]};await writeFile(preview.contentFile,JSON.stringify(content));}
const product=source?.product||preview.products[0],offers=purchaseOffers(product);
const output=new URL('../../reports/product-reference/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args.filter(arg=>arg!=='--disable-web-security')});
const errors=[],checks=[];
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/engagement',route=>route.fulfill({json:{views:0,likes:0}}));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1100});
  const response=await page.goto('http://127.0.0.1:14321/produto/'+publicProductSlug(product.id),{waitUntil:'domcontentloaded'});assert.equal(response.status(),200);
  await page.waitForFunction(()=>[...document.querySelectorAll('astro-island')].every(island=>!island.hasAttribute('ssr')));
  await page.evaluate(()=>document.fonts.load('400 16px "Plus Jakarta Sans"'));
  assert.equal(await page.locator('main h1').count(),1);
  assert.equal(await page.locator('.market-thumbnails button').count(),product.imageUrl?1:0);
  assert.equal(await page.locator('.market-quick-offer').count(),Math.min(3,new Set(offers.filter(offer=>offer.store!==offers[0]?.store).map(offer=>offer.store)).size));
  if(offers.length)assert.equal(await page.locator('.market-best-price').innerText(),money(offers[0].price));
  if(product.imageUrl)await page.locator('.market-photo-zoom img').evaluate(img=>img.decode());
  const gallery=await page.locator('.market-gallery').boundingBox(),info=await page.locator('.market-product-information').boundingBox(),buy=await page.locator('.market-buy-card').boundingBox();
  if(width===1440){assert(gallery.x<info.x&&info.x<buy.x,'three column product hero');const chart=await page.locator('.market-history-main').boundingBox(),summary=await page.locator('.market-history-sidebar').boundingBox();assert(chart.x<summary.x,'history sidebar');}
  else assert(gallery.y<info.y&&info.y<buy.y,'stacked mobile product hero');
  if(product.imageUrl){await page.getByRole('button',{name:'Ampliar imagem de '+product.name,exact:true}).click();await page.locator('dialog[open]').waitFor();await page.keyboard.press('Escape');await page.locator('dialog[open]').waitFor({state:'hidden'});}
  if(await page.locator('.market-version-filter select').count()){
   const version=await page.locator('.market-version-filter select option').nth(1).getAttribute('value');await page.locator('.market-version-filter select').selectOption(version);
   const expected=offers.filter(offer=>(offer.variantName||product.name)===version);assert.equal(await page.locator('#ofertas-produto .offer-row').count(),expected.length);assert.equal(await page.locator('.market-best-price').innerText(),money(expected[0].price));await page.locator('.market-version-filter select').selectOption('');
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow '+width);
  await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();scrollTo(0,0);});await page.screenshot({path:new URL('product-'+width+'.png',output).pathname});
  await page.locator('#historico-produto').scrollIntoViewIfNeeded();await page.screenshot({path:new URL('history-'+width+'.png',output).pathname});
  checks.push({width,status:200,offers:offers.length,history:source?.history?.length||8,product:product.name});console.log(JSON.stringify(checks.at(-1)));
 }
 assert.deepEqual(errors,[]);await writeFile(new URL('validation.json',output),JSON.stringify({status:'passed',checks,errors},null,2));
}finally{await browser.close();await preview.close();await rm(dir,{recursive:true,force:true});}
