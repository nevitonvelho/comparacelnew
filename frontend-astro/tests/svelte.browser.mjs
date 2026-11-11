import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';
const preview=await startPreview();
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args.filter(arg=>arg!=='--disable-web-security')});
const destination=new URL(process.env.SVELTE_LAYOUT_OUTPUT||'../../reports/svelte-migration/',import.meta.url);await mkdir(destination,{recursive:true});
const paths=process.env.SVELTE_LAYOUT_PATHS?JSON.parse(process.env.SVELTE_LAYOUT_PATHS):['/','/catalogo','/celulares','/celulares/pagina/2','/marcas','/marca/marca','/comparar','/comparar/phone-0-vs-phone-1','/produto/phone-0','/comunidade','/mais-acessados','/minha-conta','/entrar-app','/sobre','/contato','/politica-de-privacidade','/politica-de-cookies','/termos-de-uso','/transparencia','/blog','/blog?pagina=2','/blog/sobre','/blog/guia-0','/stories'];
const checks=[],errors=[];
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/popular-comparisons*',route=>route.fulfill({json:{comparisons:[{id:'phone-0-vs-phone-1',category:'rede-e-conectividade',views:3,products:preview.products.slice(0,2).map(({id,name,brand,imageUrl,price})=>({id,name,brand,imageUrl,price}))}],total:1,hasMore:false}}));
 await page.route('**/api/engagement',route=>route.fulfill({json:{views:0,likes:0}}));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});let headerHeight;
  for(const path of paths){
   console.log(JSON.stringify({path,width,phase:'loading'}));
   const response=await page.goto('http://127.0.0.1:14321'+path,{waitUntil:'domcontentloaded'});assert.equal(response.status(),200,path);
   await page.waitForFunction(()=>[...document.querySelectorAll('astro-island')].every(island=>!island.hasAttribute('ssr')));
   await page.locator('main h1').waitFor({timeout:10000});await page.evaluate(()=>scrollTo(0,0));await page.evaluate(()=>document.fonts.load('400 16px "Plus Jakarta Sans"'));
   assert.equal(await page.locator('.site-header').count(),1,path);assert.equal(await page.locator('.site-footer').count(),1,path);
   assert.equal(await page.locator('astro-island[renderer-url*=react]').count(),0,path);
   assert.match(await page.locator('body').evaluate(el=>getComputedStyle(el).fontFamily),/Plus Jakarta Sans/,path);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,path+': overflow at '+width);
   const header=await page.locator('.site-header').boundingBox();const title=await page.locator('main h1').boundingBox();
   assert.ok(title.y>=header.y+header.height,path+': title covered');headerHeight??=header.height;assert.equal(header.height,headerHeight,path+': header changed');
   checks.push({path,width,status:response.status(),headerHeight:header.height,font:'Plus Jakarta Sans',svelte:true});
   if(['/','/comunidade','/produto/phone-0','/comparar/phone-0-vs-phone-1','/blog/guia-0','/sobre'].includes(path))await page.screenshot({path:new URL((path==='/'?'home':path.replaceAll('/','_'))+'-'+width+'.png',destination).pathname});
  }
  console.log(JSON.stringify({width,pages:paths.length,status:'passed'}));
 }
 assert.deepEqual(errors,[]);
 await writeFile(new URL('validation.json',destination),JSON.stringify({status:'passed',checks,errors},null,2));
}catch(error){console.error(preview.logs());throw error;}finally{await browser.close();await preview.close();}
