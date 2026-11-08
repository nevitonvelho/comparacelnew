import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from 'playwright-core';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const dataUrl=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const adminUrl=dataUrl(compile(await readFile('lib/admin-model.ts','utf8')));
const {parseBlogKeywordCsv}=await import(dataUrl(compile(await readFile('lib/blog-keywords.ts','utf8')).replace('"./admin-model"',JSON.stringify(adminUrl))));
const researchCsv=await readFile('tests/fixtures/blog-ubersuggest-keywords.csv','utf8');
let csvPreviews=0,generatedResearch;
const product={id:'tv-32',name:'Smart TV 32 Polegadas Modelo A',category:'televisoes',imageUrl:null,price:999,specCount:4};
const draft={slug:'tv-32-polegadas',title:'TV 32 polegadas: compare antes de escolher',description:'Veja os critérios de compra.',introduction:'Confira as opções do catálogo.',category:'Televisões',author:'',authorBio:'',sections:[{heading:product.name,body:'Confira o modelo de 32 polegadas.',productId:product.id},{heading:'Como escolher',body:'Compare as conexões.'},{heading:'Dúvidas frequentes',body:'Meça o espaço disponível.'}],productIds:[product.id],sources:[],coverUrl:'',coverAlt:'',status:'draft',reviewed:false,publishAt:'',revision:0};
const listBlade=await readFile('deploy/laravel-admin/resources/views/admin/modules/blog.blade.php','utf8');
const blade=await readFile('deploy/laravel-admin/resources/views/admin/modules/blog-editor.blade.php','utf8');
const vendors=Object.fromEntries(await Promise.all(['editorjs','header','list','quote'].map(async name=>[name,await readFile(`deploy/laravel-admin/resources/admin/vendor/${name}.js`,'utf8')])));
const script=await readFile('deploy/laravel-admin/resources/admin/admin.js','utf8');
const css=await readFile('deploy/laravel-admin/resources/admin/admin.css','utf8');
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.setDefaultTimeout(15000);let saved;const imageSelections=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://editor.example.test/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  if(path.startsWith('/vendor/'))return route.fulfill({contentType:'application/javascript',body:vendors[path.split('/').at(-1).replace('.js','')]});
  if(path==='/painel/blog'||path==='/painel/blog/novo'||path.endsWith('/editar')){
   const listing=path==='/painel/blog',slug=path.endsWith('/editar')?draft.slug:'';
   const content=(listing?listBlade:blade).replace(/\{\{ route\('admin.blog.create'\) \}\}/g,'https://editor.example.test/painel/blog/novo').replace(/\{\{ route\('admin.module', 'blog'\) \}\}/g,'https://editor.example.test/painel/blog').replace(/\{\{ \$slug \?\? '' \}\}/g,slug);
   return route.fulfill({contentType:'text/html',body:`<meta charset="utf-8"><meta name="csrf-token" content="fixture"><style>${css}</style><div id="message" hidden></div><main>${content}</main><script id="admin-config" type="application/json">${JSON.stringify({base:'https://editor.example.test/painel',site:'https://comparacel.com.br',permissions:['blog.manage']})}</script>${listing?'':Object.keys(vendors).map(name=>`<script src="/vendor/${name}.js"></script>`).join('')}<script>${script}</script>`});
  }
  if(path.endsWith('/blog/image')){imageSelections.push(req.postDataJSON().coverProductId);assert.deepEqual(req.postDataJSON().productIds,[product.id]);return route.fulfill({json:{url:'https://example.org/capa.webp',referenceProduct:{id:product.id,name:product.name,price:999,store:'Loja'}}});}
  if(path.endsWith('/blog/products')){const input=req.postDataJSON();if(input.action==='categories')return route.fulfill({json:{categories:[{id:'televisoes',name:'Televisões'}]}});if(input.action==='browse'){assert.equal(input.category,'televisoes');assert.equal(input.query||'','');}return route.fulfill({json:{products:[product]}});}
  if(path.endsWith('/blog/generate')){const input=req.postDataJSON();if(input.action==='import-keywords'){csvPreviews++;try{return route.fulfill({json:{keywords:parseBlogKeywordCsv(input.keywordCsv)}});}catch(error){return route.fulfill({status:400,json:{error:error.message}});}}generatedResearch=input.keywordCsv;assert.deepEqual(input.productIds,[product.id]);return route.fulfill({json:{post:draft,products:[product]}});}
  if(path.endsWith('/blog')&&req.method()==='POST'){saved=req.postDataJSON();return route.fulfill({json:{post:{...saved,revision:1}}});}
  if(path.endsWith('/blog'))return route.fulfill({json:{posts:saved?[{...saved,revision:1}]:[draft]}});
  throw new Error(`Unexpected request ${path}`);
 });
 await page.route('https://example.org/capa.webp',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#473bf0"/></svg>'}));
 await page.goto('https://editor.example.test/painel/blog');
 assert.equal(await page.locator('#blog-form').count(),0,'The article list must not contain the editor.');
 await page.getByRole('link',{name:'Novo artigo',exact:true}).click();
 await page.locator('#blog-editor:not([hidden])').waitFor();
 assert.equal(await page.locator('#blog-list').count(),0,'The editor must not contain the article list.');
 await page.getByRole('button',{name:'Salvar artigo',exact:true}).click();assert.equal(await page.getByRole('tab',{name:'Conteúdo',exact:true}).getAttribute('aria-selected'),'true');assert.equal(saved,undefined);await page.getByRole('tab',{name:'Pauta e IA',exact:true}).click();
 await page.locator('#blog-keyword-file').setInputFiles({name:'keywords.csv',mimeType:'text/csv',buffer:Buffer.from(researchCsv)});
 await page.waitForFunction(()=>document.querySelector('#blog-keyword-status').textContent.startsWith('10 termos'));
 assert.equal(csvPreviews,1);assert.equal(generatedResearch,undefined);
 await mkdir('test-results/blog-keywords',{recursive:true});await page.screenshot({path:'test-results/blog-keywords/import-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Keyword preview must not overflow the mobile page');await page.screenshot({path:'test-results/blog-keywords/import-mobile.png',fullPage:true});await page.setViewportSize({width:1280,height:900});
 assert.equal(await page.locator('#blog-keyword-preview tbody tr').count(),10);
 await page.getByRole('button',{name:'Usar como principal',exact:true}).nth(2).click();
 assert.equal(await page.locator('#blog-ai input[name=keyword]').inputValue(),'melhor videogame da atualidade');
 await page.locator('#blog-ai input[name=topic]').fill('Melhor TV 32 Polegadas: Top 8 de 2026');
 await page.locator('#blog-ai input[name=keyword]').fill('TV 32 polegadas');
 await page.getByRole('button',{name:'Buscar produtos para o post',exact:true}).click();
 await page.locator('#blog-catalog-category option[value=televisoes]').waitFor({state:'attached'});await page.locator('#blog-catalog-category').selectOption('televisoes');await page.waitForFunction(()=>document.querySelector('#blog-product-status').textContent.includes('produtos encontrados'));assert.equal(await page.locator('#blog-ai input[name=keyword]').inputValue(),'TV 32 polegadas');
 await page.getByRole('button',{name:'Adicionar ao artigo',exact:true}).click();
 assert.equal(await page.locator('#blog-product-count').textContent(),'1 de 8');
 await page.getByRole('tab',{name:'Pauta e IA',exact:true}).click();
 await page.getByRole('button',{name:'Gerar artigo com produtos',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#blog-form input[name=title]').value.includes('compare antes'));
 assert.equal(await page.locator('#blog-section-rows [data-field=productId]').first().inputValue(),product.id);
 assert.equal(generatedResearch,researchCsv.replace(/^\uFEFF/,''));
 await page.getByRole('tab',{name:'Pauta e IA',exact:true}).click();
 await page.getByRole('button',{name:'Remover pesquisa importada',exact:true}).click();
 assert.equal(await page.locator('#blog-keyword-preview tbody tr').count(),0);
 await page.locator('#blog-keyword-file').setInputFiles({name:'invalid.csv',mimeType:'text/csv',buffer:Buffer.from('URL,Traffic\na,1')});
 await page.waitForFunction(()=>document.querySelector('#blog-keyword-status').textContent.startsWith('Não foi possível'));

 await page.getByRole('tab',{name:'Capa',exact:true}).click();
 await page.getByRole('button',{name:'Gerar imagem de capa',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#blog-form [name=coverUrl]').value==='https://example.org/capa.webp');
 await page.locator('#blog-cover-preview:visible').waitFor();assert.equal(saved,undefined,'Cover preview must be available before saving.');
 assert((await page.locator('#message').innerText()).includes('maior oferta ativa'));
 await mkdir('test-results/blog-editor',{recursive:true});await page.screenshot({path:'test-results/blog-editor/cover-preview.png',fullPage:true});
 await page.getByLabel('Produto de referência da capa',{exact:true}).selectOption(product.id);
 await page.getByRole('button',{name:'Gerar imagem de capa',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('produto escolhido para a capa'));
 assert.deepEqual(imageSelections,['',product.id]);
 await page.getByRole('tab',{name:'Conteúdo',exact:true}).click();
 const paragraph=page.locator('#blog-section-rows .ce-paragraph[contenteditable=true]').first();
 await paragraph.fill('');await paragraph.press('ControlOrMeta+b');await paragraph.pressSequentially('Texto revisado no editor visual.');await paragraph.press('ControlOrMeta+b');
 await page.getByRole('button',{name:'Salvar artigo',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('Artigo salvo.'));
 assert(page.url().endsWith('/blog/'+draft.slug+'/editar'));
 assert.equal(saved.sections[0].body,'Texto revisado no editor visual.');
 assert.match(saved.sections[0].blocks[0].data.text,/<b>Texto revisado no editor visual\.<\/b>/);
 await page.reload();await page.locator('#blog-editor:not([hidden])').waitFor();await page.getByRole('tab',{name:'Conteúdo',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#blog-section-rows .ce-paragraph')?.textContent==='Texto revisado no editor visual.');
 assert.equal(await page.locator('#blog-cover-product').inputValue(),product.id);assert.equal(saved.coverProductId,product.id);
 assert.deepEqual(saved.productIds,[product.id]);assert.equal(saved.sections[0].productId,product.id);assert.equal(saved.status,'draft');assert.equal(saved.reviewed,false);
 await page.waitForFunction(()=>[...document.querySelectorAll('.blog-rich-editor')].every(el=>el.querySelector('[contenteditable=true]')&&getComputedStyle(el.querySelector('[contenteditable=true]')).opacity==='1'));
 await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
 await mkdir('test-results/blog-editor',{recursive:true});await page.screenshot({path:'test-results/blog-editor/desktop.png',fullPage:true});
 await page.getByRole('tab',{name:'Produtos',exact:true}).click();
 await page.screenshot({path:'test-results/blog-editor/products.png',fullPage:true});
 await page.getByRole('button',{name:'Remover do artigo',exact:true}).click();
 assert.equal(await page.locator('#blog-section-rows [data-field=productId]').first().inputValue(),'');
 assert.equal(await page.locator('#blog-cover-product').inputValue(),'');
 await page.setViewportSize({width:390,height:844});await page.getByRole('tab',{name:'Capa',exact:true}).click();await page.locator('#blog-cover-preview:visible').waitFor();
 await page.locator('#blog-form [name=coverUrl]').fill('javascript:alert(1)');await page.waitForFunction(()=>document.querySelector('#blog-cover-status').textContent.includes('URL HTTPS válida'));assert(await page.locator('#blog-cover-preview').isHidden());
 await page.getByRole('tab',{name:'Pauta e IA',exact:true}).focus();await page.keyboard.press('ArrowRight');assert.equal(await page.getByRole('tab',{name:'Produtos',exact:true}).getAttribute('aria-selected'),'true');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);console.log('Blog editor: tabs, keyboard navigation, required fields, cover preview before save, persisted selection, product cards and mobile passed.');
}finally{await browser.close();}
