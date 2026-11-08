import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';

const preview=await startPreview();
const output=new URL('../../reports/skeleton/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args.filter(arg=>arg!=='--disable-web-security')});
const errors=[],checks=[];
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});return {promise,release};};
const hydrated=page=>page.waitForFunction(()=>[...document.querySelectorAll('astro-island')].every(island=>!island.hasAttribute('ssr')));
async function capture(page,name,width){
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,name);
 await page.screenshot({path:new URL(`${name}-${width}.png`,output).pathname});
}
try{
 const page=await browser.newPage({reducedMotion:'reduce'});
 page.on('pageerror',error=>errors.push(error.message));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});
  await page.route('**/api/engagement',route=>route.fulfill({json:{views:0,likes:0}}));
  // Hold real requests until the pending state has been inspected.
  const session=gate();
  await page.route('**/api/auth/session',async route=>{await session.promise;await route.continue();});
  await page.goto('http://127.0.0.1:14321/minha-conta',{waitUntil:'domcontentloaded'});
  await hydrated(page);
  const account=page.locator('main [aria-busy="true"]');
  await expect(account).toBeVisible();
  assert.ok(await account.locator('.skeleton').count()>4);
  assert.equal(await account.locator('.skeleton').first().evaluate(el=>getComputedStyle(el).animationName),'none');
  await capture(page,'account',width);
  session.release();
  await expect(page.getByRole('heading',{name:/Guarde seus favoritos/})).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);

  const image=gate();
  await page.route('**/brand/favicon.svg',async route=>{if(route.request().resourceType()==='image')await image.promise;await route.continue();});
  await page.goto('http://127.0.0.1:14321/produto/phone-0',{waitUntil:'domcontentloaded'});
  await hydrated(page);
  await expect(page.locator('.product-image-skeleton')).toBeVisible();
  await capture(page,'product',width);
  image.release();
  await expect(page.locator('.product-image-skeleton')).toHaveCount(0);
  await page.getByRole('button',{name:'Ampliar imagem de Celular Modelo 00',exact:true}).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  // A cached image also clears the skeleton after hydration.
  await page.reload({waitUntil:'domcontentloaded'});
  await hydrated(page);
  await expect(page.locator('.product-image-skeleton')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Ampliar imagem de Celular Modelo 00',exact:true})).toBeEnabled();

  let ranking=gate(),result={json:{comparisons:[{id:'phone-0-vs-phone-1',category:'celulares',views:3,products:preview.products.slice(0,2)}],total:1,hasMore:true}};
  await page.route('**/api/popular-comparisons?*',async route=>{const pending=ranking;await pending.promise;await route.fulfill(result);});
  await page.goto('http://127.0.0.1:14321/comunidade',{waitUntil:'domcontentloaded'});
  await hydrated(page);
  await expect(page.getByRole('status',{name:'Carregando comparações…'})).toBeVisible();
  await capture(page,'comparisons',width);
  ranking.release();
  await expect(page.locator('.ranking-pair-card')).toHaveCount(1);
  ranking=gate();
  await page.getByRole('button',{name:'Carregar mais comparações'}).click();
  await expect(page.getByRole('status',{name:'Carregando comparações…'})).toBeVisible();
  await expect(page.locator('.ranking-pair-card')).toHaveCount(1);
  result={json:{comparisons:[],total:1,hasMore:false}};
  ranking.release();
  await expect(page.getByRole('status',{name:'Carregando comparações…'})).toHaveCount(0);
  await expect(page.locator('.ranking-pair-card')).toHaveCount(1);
  // Errors must end the skeleton and keep a retry available.
  ranking=gate();
  await page.getByRole('button',{name:'Últimos 7 dias',exact:true}).click();
  await expect(page.getByRole('status',{name:'Carregando comparações…'})).toBeVisible();
  result={status:503,json:{error:'Fixture unavailable'}};
  ranking.release();
  await expect(page.getByRole('button',{name:'Tentar novamente'})).toBeVisible();
  await expect(page.getByRole('status',{name:'Carregando comparações…'})).toHaveCount(0);
  await page.unrouteAll({behavior:'wait'});
  checks.push({width,account:true,image:true,cachedImage:true,ranking:true,append:true,errorRecovery:true,reducedMotion:true});
  console.log(JSON.stringify(checks.at(-1)));
 }
 assert.deepEqual(errors,[]);
 await writeFile(new URL('validation.json',output),JSON.stringify({status:'passed',checks,errors},null,2));
}finally{await browser.close();await preview.close();}
