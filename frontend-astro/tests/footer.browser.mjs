import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import packaged from '@sparticuz/chromium';
import {startPreview} from './preview.mjs';
const origin=process.env.FOOTER_ACCEPTANCE_URL;
const preview=origin?null:await startPreview();
const output=new URL(origin?'../../reports/footer-production/':'../../reports/footer/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:await packaged.executablePath(),headless:true,args:packaged.args.filter(arg=>arg!=='--disable-web-security')});
const checks=[],errors=[];
try{
 const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://www.googletagmanager.com/**',route=>route.fulfill({contentType:'application/javascript',body:''}));
 await page.route('https://pagead2.googlesyndication.com/**',route=>route.fulfill({contentType:'application/javascript',body:''}));
 await page.route('**/api/engagement',route=>route.fulfill({json:{views:0,likes:0}}));
 await page.route('**/api/product-metrics',route=>route.fulfill({json:{products:{}}}));
 for(const width of [1440,1024,768,390,320]){
  await page.setViewportSize({width,height:1000});
  const response=await page.goto((origin||'http://127.0.0.1:14321')+'/sobre',{waitUntil:'domcontentloaded'});assert.equal(response.status(),200);
  await page.waitForFunction(()=>[...document.querySelectorAll('astro-island')].every(island=>!island.hasAttribute('ssr')));
  const footer=page.locator('.site-footer');await expect(footer).toHaveCount(1);
  await footer.locator('img').evaluateAll(images=>images.forEach(img=>{img.loading='eager';}));
  await footer.locator('img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await footer.locator('input[type=email]').count(),0,'no unconnected newsletter form');
  assert.equal(await footer.locator('.footer-apps a,.footer-apps button').count(),0,'unpublished apps have no fake download action');
  assert.equal(await footer.getByRole('navigation',{name:'Informações',exact:true}).count(),1);
  await expect(footer.getByRole('link',{name:'Explorar produtos',exact:true})).toHaveAttribute('href','/catalogo');
  await expect(footer.getByRole('link',{name:'Ver meus favoritos',exact:true})).toHaveAttribute('href','/minha-conta?aba=favoritos');
  assert.equal(await footer.locator('.footer-stores img').count(),5);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow '+width);
  await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});
  await footer.screenshot({path:new URL('footer-'+width+'.png',output).pathname});
  await footer.getByRole('link',{name:'Voltar ao topo',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.pageLoading),undefined,'back-to-top must not start navigation loading');
  checks.push({width,imagesLoaded:true,noOverflow:true,links:true,backToTop:true});console.log(JSON.stringify(checks.at(-1)));
 }
 assert.deepEqual(errors,[]);
 await writeFile(new URL('validation.json',output),JSON.stringify({status:'passed',checks,errors},null,2));
}finally{await browser.close();if(preview)await preview.close();}
