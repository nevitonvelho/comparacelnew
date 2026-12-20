import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import sharp from 'sharp';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const data=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const admin=data(compile(await readFile('lib/admin-model.ts','utf8')));
const api=data(`export const adminHeaders={};export async function requireAdministrator(){return {uid:'editor'};}export async function readAdminJson(r){return r.json();}export function adminFailure(e){return Response.json({error:e.message},{status:e.status||500});}`);
const storage=data(`export async function getDownloadURL(file){return file.url;}`);
const firebase=data(`export function getAdminBucket(){return {file(name){return {async save(bytes,options){if(!/^products\\/(admin|import)\\/[a-zA-Z0-9-]{1,80}\\.(png|jpe?g|webp)$/.test(name))throw new Error('Upload path rejected');globalThis.blogImageUpload={name,bytes,options};this.url='https://example.org/api/v1/media/cover';}};}};}export function getAdminDatabase(){return {runTransaction:fn=>fn({get:async()=>({data:()=>null}),set(){}}),collection:()=>({doc:()=>({}),add:async()=>{}})};}`);
const composition=data(compile(await readFile("lib/blog-cover-composition.ts","utf8")));
const products=data('export async function readBlogProducts(ids){globalThis.coverReadIds=ids;return globalThis.coverProducts||[];}');
const offers=data(compile(await readFile('lib/product-offers.ts','utf8')));
let source=compile(await readFile('server/api/admin/blog/image/route.ts','utf8'));
for(const [name,value]of Object.entries({'sharp':import.meta.resolve('sharp'),'@/lib/http':import.meta.resolve('./helpers/http.mjs'),'@/lib/admin-api':api,'@/lib/firebase/admin':firebase,'@/lib/laravel-storage':storage,'@/lib/admin-model':admin,'@/lib/blog-cover-composition':composition,'@/lib/blog-products':products,'@/lib/product-offers':offers}))source=source.replaceAll(JSON.stringify(name),JSON.stringify(value));
const {POST}=await import(data(source));
test('generated cover uses an accepted media path and uploads a valid WebP without another paid request',async()=>{
 const originalFetch=globalThis.fetch,key=process.env.OPENAI_API_KEY;
 const bytes=await sharp({create:{width:160,height:90,channels:3,background:'#473bf0'}}).png().toBuffer();
 process.env.OPENAI_API_KEY='fixture-key';let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,'https://api.openai.com/v1/images/generations');assert.equal(options.headers.Authorization,'Bearer fixture-key');const body=JSON.parse(options.body);assert.equal(body.size,'1536x1024');assert.match(body.prompt,/NO TEXT, NO LETTERS, NO NUMBERS/);assert.match(body.prompt,/No graphic overlays, icons/);assert(!body.prompt.includes('Article title:'));assert.match(body.prompt,/never reproduce any of its words or numbers/);assert.match(body.prompt,/Show EXACTLY ONE instance/);return Response.json({data:[{b64_json:bytes.toString('base64')}]});};
 try{
  const response=await POST(new Request('https://example.org/api/admin/blog/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'TV 32 polegadas',topic:'Como escolher'})}));
  assert.equal(response.status,201,JSON.stringify(await response.clone().json()));
  assert.equal(calls,1);assert.match(globalThis.blogImageUpload.name,/^products\/admin\/blog-cover-[a-f0-9-]+\.webp$/);
  assert.equal((await sharp(globalThis.blogImageUpload.bytes).metadata()).format,'webp');
  assert.equal((await response.json()).url,'https://example.org/api/v1/media/cover');
 }finally{globalThis.fetch=originalFetch;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;delete globalThis.blogImageUpload;}
});

test('cover sends the photo of the highest active affiliate offer as an OpenAI image reference',async()=>{
 const originalFetch=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture-key';
 const photo=await sharp({create:{width:120,height:180,channels:3,background:'#15a366'}}).png().toBuffer();
 const expensive='https://api.comparacel.com.br/api/v1/media/'+'a'.repeat(64);
 const offer=(id,price,available=true)=>({id,price,available,url:'https://www.amazon.com.br/affiliate/'+id,store:'Loja'});
 globalThis.coverProducts=[{id:'a',name:'Ar-condicionado Split A',imageUrl:expensive,offers:[offer('cheap',100),offer('highest',500),offer('unavailable',1000,false)]},{id:'b',name:'Produto B',imageUrl:'https://api.comparacel.com.br/api/v1/media/'+'b'.repeat(64),offers:[offer('other',400)]}];
 let downloads=0,generations=0;
 globalThis.fetch=async(url,options)=>{
  if(url===expensive){downloads++;assert.equal(options.redirect,'error');assert(!options.headers?.Authorization);return new Response(photo,{headers:{'Content-Type':'image/png'}});}
  assert.equal(url,'https://api.openai.com/v1/images/edits');generations++;assert(options.body instanceof FormData);assert(!options.headers['Content-Type']);assert.equal(options.body.get('model'),'gpt-image-2.5-flare');assert.equal(options.body.get('image[]').type,'image/png');assert.equal((await sharp(Buffer.from(await options.body.get('image[]').arrayBuffer())).metadata()).width,120);assert.match(options.body.get('prompt'),/Preserve the product's actual shape/);assert.match(options.body.get('prompt'),/NO TEXT, NO LETTERS, NO NUMBERS/);assert.match(options.body.get('prompt'),/Show exactly one indoor evaporator unit/);assert.match(options.body.get('prompt'),/Omit the outdoor condenser\/compressor unit entirely/);assert.match(options.body.get('prompt'),/Never copy a catalog collage/);
  return Response.json({data:[{b64_json:photo.toString('base64')}]});
 };
 try{
  const response=await POST(new Request('https://example.org/api/admin/blog/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Guia de compra',topic:'Produtos',productIds:['b','a']})}));
  assert.equal(response.status,201,JSON.stringify(await response.clone().json()));const body=await response.json();assert.equal(body.referenceProduct.id,'a');assert.equal(body.referenceProduct.price,500);assert.deepEqual(globalThis.coverReadIds,['b','a']);assert.equal(downloads,1);assert.equal(generations,1);
 }finally{globalThis.fetch=originalFetch;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;delete globalThis.coverProducts;delete globalThis.coverReadIds;delete globalThis.blogImageUpload;}
});
test('cover rejects invalid selection or missing/untrusted reference images before paid generation',async()=>{
 const originalFetch=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture-key';let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('No calls expected');};
 try{
  for(const [ids,products]of [[['../private'],[]],[['a'],[{id:'a',name:'A',imageUrl:null,offers:[{id:'a',price:100,available:true,url:'https://www.amazon.com.br/aff'}]}]],[['a'],[{id:'a',name:'A',imageUrl:'http://127.0.0.1/private',offers:[{id:'a',price:100,available:true,url:'https://www.amazon.com.br/aff'}]}]]]){
   globalThis.coverProducts=products;const response=await POST(new Request('https://example.org/api/admin/blog/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Guia',topic:'Produtos',productIds:ids})}));assert.equal(response.status,400);
  }
  assert.equal(calls,0);
 }finally{globalThis.fetch=originalFetch;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;delete globalThis.coverProducts;}
});


test('explicit cover product overrides the highest-priced product and rejects stale or unrelated selections before payment',async()=>{
 const originalFetch=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture-key';
 const photo=await sharp({create:{width:80,height:80,channels:3,background:'#dddddd'}}).png().toBuffer();
 const image='https://api.comparacel.com.br/api/v1/media/'+'c'.repeat(64);
 const offer=(price)=>({id:'offer',price,available:true,url:'https://www.amazon.com.br/affiliate',store:'Loja'});
 globalThis.coverProducts=[{id:'chosen',name:'Cafeteira escolhida',imageUrl:image,offers:[offer(100)]},{id:'expensive',name:'Mais caro',imageUrl:image+'invalid',offers:[offer(1000)]}];
 let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;if(url===image)return new Response(photo,{headers:{'Content-Type':'image/png'}});assert.equal(url,'https://api.openai.com/v1/images/edits');assert.match(options.body.get('prompt'),/Cafeteira escolhida/);return Response.json({data:[{b64_json:photo.toString('base64')}]});};
 const request=coverProductId=>new Request('https://example.org/api/admin/blog/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Guia',topic:'Cafeteiras',productIds:['chosen','expensive'],coverProductId})});
 try{
  const response=await POST(request('chosen'));assert.equal(response.status,201);const body=await response.json();assert.equal(body.referenceProduct.id,'chosen');assert.equal(body.referenceProduct.price,100);assert.equal(calls,2);
  for(const id of ['not-in-article',{},'../private'])assert.equal((await POST(request(id))).status,400);
  globalThis.coverProducts=globalThis.coverProducts.filter(p=>p.id!=='chosen');assert.equal((await POST(request('chosen'))).status,400);assert.equal(calls,2);
 }finally{globalThis.fetch=originalFetch;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;delete globalThis.coverProducts;delete globalThis.blogImageUpload;}
});

test('story images request portrait generation and preserve a vertical output',async()=>{
 const original=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture';const bytes=await sharp({create:{width:160,height:240,channels:3,background:'#473bf0'}}).png().toBuffer();
 try{globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);assert.equal(body.size,'1024x1536');assert.match(body.prompt,/Vertical portrait composition/);return Response.json({data:[{b64_json:bytes.toString('base64')}]});};const response=await POST(new Request('https://example.org/api/admin/blog/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Dicas de compra',topic:'Cafeteiras',format:'story'})}));assert.equal(response.status,201);const meta=await sharp(globalThis.blogImageUpload.bytes).metadata();assert(Math.abs(meta.width/meta.height-9/16)<0.01);
 }finally{globalThis.fetch=original;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;delete globalThis.blogImageUpload;}
});

test('AI story posters fill an exact 3:4 frame without letterbox bars',async()=>{
 const original=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture';const bytes=await sharp({create:{width:256,height:384,channels:3,background:'#345678'}}).png().toBuffer();
 try{globalThis.fetch=async(url,options)=>{assert.equal(JSON.parse(options.body).size,'1024x1536');return Response.json({data:[{b64_json:bytes.toString('base64')}]});};const response=await POST(new Request('https://example.org/api/admin/blog/image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Dicas de compra',topic:'Fogões',format:'story-poster'})}));assert.equal(response.status,201);const meta=await sharp(globalThis.blogImageUpload.bytes).metadata();assert.equal(meta.width,768);assert.equal(meta.height,1024);
 }finally{globalThis.fetch=original;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;delete globalThis.blogImageUpload;}
});
