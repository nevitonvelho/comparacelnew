import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

export async function startPreview({ production = false, authenticated = false, catalogFile } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'astro-pages-'));
  const fixture = join(dir, 'products.json'), contentFile = join(dir, 'content.json');
  const products = Array.from({length:30}, (_, index) => ({
    id: `phone-${index}`, name: `Celular Modelo ${String(index).padStart(2,'0')}`, brand: 'Marca', category: 'celulares', score: '8', price: index+100,
    imageUrl: '/brand/favicon.svg', label: '', specs: [{key:'tela',slug:'tela',name:'Tela',group:'Tela',order:1,display:'6 polegadas',number:6,higherIsBetter:true}], highlights: [],
    offers: [{id:'offer',store:'Amazon',url:'https://www.amazon.com.br/dp/B000000000',price:index+100,available:true}],
  }));
  products[0].description='Confira as características deste modelo, compare preços entre lojas e escolha a oferta que atende à sua necessidade. Verifique a versão, a disponibilidade e as condições de pagamento antes de comprar.';
  products[0].specs.push({key:'ram',slug:'memoria-ram',name:'Memória RAM',group:'Memória',order:2,display:'8 GB de RAM',number:8,higherIsBetter:true},{key:'storage',slug:'armazenamento',name:'Armazenamento',group:'Memória',order:3,display:'128 GB',number:128,higherIsBetter:true},{key:'cor',slug:'cor',name:'Cor',group:'Design',order:4,display:'Azul',number:null,higherIsBetter:null});
  products[0].offers=['Amazon','Mercado Livre','Shopee'].map((store,index)=>({id:'offer-'+index,store,url:['https://www.amazon.com.br/dp/B000000000','https://produto.mercadolivre.com.br/MLB-1','https://shopee.com.br/product/1/1'][index],price:100+index*12,available:true,priceCondition:index===0?'pix':'standard'}));
  products[2].offers=[{...products[2].offers[0],priceFrom:true},{...products[2].offers[0],id:'exact',store:'Shopee',url:'https://shopee.com.br/product/1/2',price:140}];
  products[3].searchTitle='Celular Modelo 03: ficha técnica, preço e onde comprar hoje';
  products[0].seoLinks=[{path:'/produto/phone-1',label:'Notebook VAIO FE16 AMD Ryzen 5-5625U com 16 GB de memória, SSD de 512 GB, tela Full HD de 16 polegadas e teclado numérico'}];
  products[1].name='Celular Modelo 01 com nome comercial muito comprido, 256 GB, 12 GB de RAM e câmera tripla';
  const histories={'phone-0':Array.from({length:8},(_,index)=>({date:new Date(Date.now()-(16-index*2)*86400000).toISOString(),price:[120,140,110,100,110,120,115,125][index],storeId:'offer-0'}))};
  const date = new Date(Date.now()-86400000).toISOString();
  const posts = Array.from({length:8},(_, index)=>({slug:`guia-${index}`,title:`Guia de compra ${index}`,description:`Descrição do guia ${index}`,category:'Celulares',coverUrl:'/brand/favicon.svg',coverAlt:'Capa do guia',author:'Comparacel',authorBio:'Equipe editorial',publishAt:date,updatedAt:date,introduction:'Como escolher seu modelo.',sections:[{heading:'Tela e bateria',body:'Confira as características antes de comprar.',productId:'phone-0'}],sources:[{label:'Fabricante',url:'https://example.com/fonte'}],productIds:['phone-0','phone-1']}));
  const stories = [{slug:'dicas-celular',articleSlug:'guia-0',title:'Dicas de celular',description:'Como escolher um celular.',author:'Comparacel',posterUrl:'https://example.com/poster.webp',slides:Array.from({length:4},()=>({heading:'Confira a tela',body:'Compare as especificações.',imageUrl:'https://example.com/image.webp',imageAlt:'Celular',productId:'phone-0',fit:'contain'})),status:'published',reviewed:true,revision:1,createdAt:date,updatedAt:date,publishAt:date}];
  await writeFile(fixture,JSON.stringify(products));
  await writeFile(contentFile,JSON.stringify({posts,stories,histories,comparisons:[{id:'phone-0-vs-phone-1',category:'rede-e-conectividade',views:3,updatedAt:1,productIds:['phone-0','phone-1'],products:products.slice(0,2).map(({id,name,brand,imageUrl,price})=>({id,name,brand,category:'rede-e-conectividade',imageUrl,price}))}],popularProducts:products.slice(0,4).map(({id,name,brand,category,imageUrl,price},index)=>({product:{id,name,brand,category,imageUrl,price},views:40-index,rank:index+1}))}));
  const requests=[];
  const documents = new Map();
  const user = { uid: 'astro-test-user', displayName: 'Conta Teste', email: 'fixture@example.com', photoURL: null };
  const isAuthenticated = req => authenticated && /(?:^|; )astro_session=fixture(?:;|$)/.test(req.headers.cookie || '');
  const upstream=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    requests.push({url:req.url,method:req.method,headers:req.headers,body:Buffer.concat(chunks).toString()});
    res.setHeader('Content-Type','application/json');
    const url = new URL(req.url, 'http://backend.test');
    const reply = (status, body) => { res.statusCode=status; res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(body)); };
    if (url.pathname === '/auth/google/redirect') {
      res.setHeader('Set-Cookie',['state=one; HttpOnly; Path=/','nonce=two; HttpOnly; Path=/']);
      return reply(200,{url: 'https://accounts.google.com/o/oauth2/v2/auth?state=fixture&code_challenge=fixture'});
    }
    if (url.pathname === '/auth/google/callback') {
      res.setHeader('Set-Cookie','astro_session=fixture; HttpOnly; SameSite=Lax; Path=/');
      return reply(200,{user});
    }
    if (url.pathname === '/auth/session') {
      if(req.method === 'DELETE') res.setHeader('Set-Cookie','astro_session=; Max-Age=0; Path=/');
      return reply(200,{user:req.method === 'DELETE' ? null : isAuthenticated(req) ? user : null,csrfToken:'fixture'});
    }
    if (url.pathname === '/auth/identity') return reply(200,{account:isAuthenticated(req) ? {...user,emailVerified:true,disabled:false,providerData:[{providerId:'google.com'}],customClaims:{}} : null});
    if (url.pathname.startsWith('/api/v1/internal/')) {
      assert.equal(req.headers.authorization,'Bearer fixture-service-token');
      const input=JSON.parse(Buffer.concat(chunks).toString() || '{}');
      const record=path=>({path,data:documents.get(path) ?? (path.startsWith('products/phone-') ? {isActive:true,categorySlug:'celulares'} : null),version:'fixture'});
      const action=url.pathname.split('/').at(-1);
      if(action === 'get') return reply(200,{documents:input.paths.map(record)});
      if(action === 'query') return reply(200,{documents:[...documents.keys()].filter(path=>path.startsWith(input.collection+'/')).map(record),version:'fixture'});
      if(action === 'commit') {
        for(const write of input.writes) {
          if(write.operation === 'delete') documents.delete(write.path);
          else documents.set(write.path,write.data);
        }
        return reply(200,{updated:true});
      }
      if(action === 'images') return reply(200,{images:{}});
    }
    return reply(404,{error:'Unknown fixture backend route'});
  });
  upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
  const server=spawn(process.execPath,['dist/server/entry.mjs'],{
    cwd:new URL('../',import.meta.url),env:{...process.env,HOST:'127.0.0.1',PORT:'14321',CATALOG_PREVIEW_FILE:catalogFile || fixture,...(authenticated ? {SITE_ORIGIN:"http://127.0.0.1:14321"} : {}),CONTENT_PREVIEW_FILE:contentFile,PREVIEW_MODE:production?'false':'true',LARAVEL_BACKEND_URL:`http://127.0.0.1:${upstream.address().port}`,LARAVEL_API_TOKEN:'fixture-service-token',LARAVEL_SESSION_COOKIE:'astro_session'},stdio:['ignore','pipe','pipe'],
  });
  let logs='';server.stdout.on('data',chunk=>{logs+=chunk;});server.stderr.on('data',chunk=>{logs+=chunk;});
  const get=(path,options={})=>fetch(`http://127.0.0.1:14321${path}`,{signal:AbortSignal.timeout(10000),...options});
  let ready=false;
  for(let attempt=0;attempt<100;attempt++) {try{await get('/robots.txt');ready=true;break;}catch{if(server.exitCode!==null)break;await new Promise(resolve=>setTimeout(resolve,50));}}
  if (!ready) { if(server.exitCode===null)server.kill(); upstream.closeAllConnections(); await new Promise(resolve=>upstream.close(resolve)); await rm(dir,{recursive:true,force:true}); }
  assert.ok(ready,logs);
  return {get,documents,fixture,contentFile,products,requests,logs:()=>logs,close:async()=>{if(server.exitCode===null){const exited=once(server,'exit');server.kill();await exited;}upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));await rm(dir,{recursive:true,force:true});}};
}
