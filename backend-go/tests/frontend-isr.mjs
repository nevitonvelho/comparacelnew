import assert from 'node:assert/strict';
import { readFile, writeFile, cp, mkdir, open } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { load } from 'cheerio';

const config=JSON.parse(await readFile(process.argv[2],'utf8'));
for(const name of ['backend','frontend','control']){const u=new URL(config[name]);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.protocol,'http:');}
const directory=join(config.workspace,'frontend');await mkdir(directory,{mode:0o700});
await cp(config.build,directory,{recursive:true,filter:path=>!basename(path).startsWith('.env')&&!path.includes('/.next/cache/')});
if(!existsSync(join(directory,'.next/static')))await cp(resolve('../../../.next/static'),join(directory,'.next/static'),{recursive:true});
const log=await open(join(config.workspace,'server.log'),'w',0o600);
const child=spawn(process.execPath,['--max-old-space-size=384','--require',resolve('../../tests/fixtures/frontend-network.cjs'),join(directory,'server.js')],{
 cwd:directory,env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',PORT:new URL(config.frontend).port,HOSTNAME:'127.0.0.1',NEXT_TELEMETRY_DISABLED:'1',
 LARAVEL_BACKEND_URL:config.backend,LARAVEL_API_TOKEN:config.token,ADMIN_CACHE_TOKEN:config.token,NEXT_PUBLIC_SITE_URL:'https://comparacel.com.br',STAGING_NETWORK_REPORT:join(config.workspace,'network.json')},stdio:['ignore',log.fd,log.fd],
});
const exited=once(child,'exit'),checks=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function control(action){const r=await fetch(config.control+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+config.token},signal:AbortSignal.timeout(35000)});assert.equal(r.status,200,'worker control failed');}
async function mutate(path,method,value){const r=await fetch(config.backend+'/painel/servicos/'+path,{method,headers:{'Content-Type':'application/json',Cookie:config.cookie,'X-CSRF-TOKEN':config.csrf,Origin:'https://api.comparacel.com.br'},body:JSON.stringify(value),signal:AbortSignal.timeout(30000)});assert.ok([200,201].includes(r.status),`native mutation status ${r.status}; details remain private`);return (await r.json()).product;}
function input(id,name,price){return {id,revision:0,name,description:'Synthetic private ISR fixture',brandId:'brand',category:'celulares',imageUrl:'',isActive:true,overallScore:8,metaTitle:'',metaDescription:'',specs:[],highlights:[],offers:[{id:'offer',storeId:'store',price,url:'https://example.test/product',available:true}]};}
async function page(id){
 const r=await fetch(config.frontend+'/produto/'+id,{redirect:'manual',signal:AbortSignal.timeout(30000)});const html=await r.text(),$=load(html);
 const schemas=$('script[type="application/ld+json"]').map((_,el)=>JSON.parse($(el).text())).get();
 const product=schemas.find(v=>v?.['@type']==='Product');const prices=[];
 function visit(v){if(!v||typeof v!=='object')return;for(const [k,x]of Object.entries(v)){if(['price','lowPrice','highPrice'].includes(k))prices.push(Number(x));else visit(x);}}
 visit(product?.offers);
 return {status:r.status,h1:$('h1').text(),title:$('title').text(),og:$('meta[property="og:title"]').attr('content'),canonical:$('link[rel="canonical"]').attr('href'),productName:product?.name,prices,cache:r.headers.get('x-nextjs-cache')};
}
async function until(label,predicate){const end=Date.now()+25000;let result;while(Date.now()<end){result=await predicate();if(result){checks.push(label);console.log(JSON.stringify({step:label,passed:true}));return result;}await sleep(300);}assert.fail(label+' did not converge; private log retained');}
async function visible(id,name,price){return until('visible:'+name,async()=>{const p=await page(id);return p.status===200&&p.h1.includes(name)&&p.title.includes(name)&&p.og?.includes(name)&&p.productName===name&&p.prices.includes(price)&&p.canonical===`https://comparacel.com.br/produto/${id}`?p:null;});}
async function sitemapHas(id){const r=await fetch(config.frontend+'/sitemap.xml',{signal:AbortSignal.timeout(30000)});assert.equal(r.status,200);const $=load(await r.text(),{xmlMode:true});return $('loc').map((_,el)=>$(el).text()).get().includes(`https://comparacel.com.br/produto/${id}`);}
let completed=false,ttlPassed=false;
try{
 let ready=false;for(let i=0;i<100;i++){if(child.exitCode!==null)break;try{const r=await fetch(config.frontend+'/api/internal/catalog-cache',{method:'POST',headers:{Authorization:'Bearer '+config.token},signal:AbortSignal.timeout(1000)});if(r.status===200){ready=true;break;}}catch{}await sleep(200);}assert.ok(ready,'private Next standalone did not start');
 const id='go-isr-fixture';assert.equal((await page(id)).status,404);checks.push('cached-404-before-create');
 let product=await mutate('products','POST',input(id,'Celular Go ISR Inicial',100));await control('drain');await visible(id,product.name,100);await until('sitemap-after-create',async()=>await sitemapHas(id));
 await control('pause');product=await mutate('products/'+id,'PATCH',{...product,name:'Celular Go ISR Editado',offers:product.offers.map(o=>({...o,price:129.99}))});
 const stale=await page(id);assert.ok(stale.h1.includes('Celular Go ISR Inicial')&&stale.prices.includes(100),'expected cached product before invalidation');checks.push('cached-content-before-worker');
 await control('drain');await visible(id,product.name,129.99);
 product=await mutate('products/'+id+'/status','PATCH',{revision:product.revision,isActive:false});await control('drain');await until('draft-becomes-404',async()=>(await page(id)).status===404);await until('draft-removed-from-sitemap',async()=>!await sitemapHas(id));
 product=await mutate('products/'+id+'/status','PATCH',{revision:product.revision,isActive:true});await control('drain');await visible(id,product.name,129.99);
 await mutate('products/'+id,'DELETE',{revision:product.revision});await control('drain');await until('deleted-product-becomes-404',async()=>(await page(id)).status===404);
 if(config.waitSeconds>0){
  const ttlID='go-isr-ttl';let ttl=await mutate('products','POST',input(ttlID,'Celular Go TTL Inicial',200));await control('drain');await visible(ttlID,ttl.name,200);await control('pause');
  ttl=await mutate('products/'+ttlID,'PATCH',{...ttl,name:'Celular Go TTL Expirado',offers:ttl.offers.map(o=>({...o,price:219.99}))});
  assert.ok((await page(ttlID)).h1.includes('Celular Go TTL Inicial'));
  const start=Date.now();while(Date.now()-start<config.waitSeconds*1000){console.log(JSON.stringify({step:'natural-ttl-wait',elapsedSeconds:Math.round((Date.now()-start)/1000),targetSeconds:config.waitSeconds}));await sleep(Math.min(60000,config.waitSeconds*1000-(Date.now()-start)));}
  await visible(ttlID,ttl.name,219.99);ttlPassed=true;
  await control('drain');await mutate('products/'+ttlID,'DELETE',{revision:ttl.revision});await control('drain');
 }
 completed=true;
}finally{
 child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),10000);await exited;clearTimeout(timer);await log.close();
}
const network=JSON.parse(await readFile(join(config.workspace,'network.json'),'utf8'));assert.ok(network.allowed>0&&network.blocked===0,'external fetch attempted in frontend rehearsal');
const report={sameExistingBuild:true,buildID:(await readFile(join(config.build,'.next/BUILD_ID'),'utf8')).trim(),nativeWrites:true,realOutboxWorker:true,onDemandPassed:completed,checks,productionCacheTTLSeconds:1800,naturalTTLWaitSeconds:config.waitSeconds,naturalTTLPassed:ttlPassed,network,productionModified:false};
await writeFile(config.report,JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(JSON.stringify({onDemandPassed:true,naturalTTLPassed:ttlPassed,checks:checks.length}));
