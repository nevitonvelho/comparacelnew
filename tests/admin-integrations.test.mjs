import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const token='t'.repeat(48),cacheToken='c'.repeat(48),backendToken='b'.repeat(48);
const store=new Map([
 ['brands/samsung',{name:'Samsung',slug:'samsung'}],['categories/celulares',{name:'Celulares',slug:'celulares'}],['stores/amazon',{name:'Amazon',slug:'amazon'}],
 ['products/phone',{name:'Samsung Galaxy S25',slug:'phone',brandId:'samsung',brandName:'Samsung',categorySlug:'celulares',isActive:true,adminRevision:2,offers:[{id:'amazon-1',storeId:'amazon',storeName:'Amazon',url:'https://amazon.com.br/dp/B000000001?tag=original',priceCents:12345,is_available:true,external_id:'B000000001'}],specs:[{keySlug:'ram',name:'RAM',group:'Memória',type:'number',value_number:8,unit:'GB'}]}],
]);
let cacheCalls=0,commits=0,backendOrigin='',workerOrigin='',child,out,runtime,stderr='';
const account={uid:'owner',email:'owner@example.test',displayName:'Owner',emailVerified:true,disabled:false,providerData:[{providerId:'google.com'}],customClaims:{admin:true},metadata:{creationTime:'',lastSignInTime:''}};
const backend=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');res.setHeader('Content-Type','application/json');
 const reply=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data));};
 if(url.pathname==='/cache'){assert.equal(req.headers.authorization,'Bearer '+cacheToken);cacheCalls++;return reply(200,{updated:true});}
 if(req.headers.authorization!=='Bearer '+backendToken)return reply(401,{});
 if(url.pathname==='/auth/identity')return reply(200,{account:req.headers.cookie?.includes('session=valid')?account:null});
 const chunks=[];for await(const part of req)chunks.push(part);const body=JSON.parse(Buffer.concat(chunks).toString()||'{}');
 const document=path=>({path,data:store.get(path)||null,version:store.has(path)?'version-'+commits:null});
 const action=url.pathname.split('/').at(-1);
 if(action==='get')return reply(200,{documents:body.paths.map(document)});
 if(action==='images')return reply(200,{images:{}});
 if(action==='auth-users')return reply(200,body.uid?{user:account}:{users:[account]});
 if(action==='query'||action==='count'){
  let docs=[...store.keys()].filter(path=>path.startsWith(body.collection+'/')&&path.split('/').length===body.collection.split('/').length+1).map(document);
  for(const f of body.filters||[])docs=docs.filter(d=>f.field==='__name__'?true:f.operator==='=='?d.data[f.field]===f.value:f.operator==='<='?d.data[f.field]<=f.value:true);
  docs.sort((a,b)=>a.path.localeCompare(b.path));if(body.after)docs=docs.filter(d=>d.path.split('/').at(-1)>body.after);if(body.limit)docs=docs.slice(0,body.limit);
  return reply(200,action==='count'?{count:docs.length}:{documents:docs,version:'query-version'});
 }
 if(action==='commit'){
  for(const write of body.writes){if(write.operation==='delete')store.delete(write.path);else store.set(write.path,write.merge||write.operation==='update'?{...store.get(write.path),...write.data}:write.data);}commits++;return reply(200,{committed:true});
 }
 reply(404,{});
});
async function request(path,method='GET',body,session=true,key=token){return fetch(workerOrigin+'/api/admin/'+path,{method,redirect:'manual',headers:{'X-Admin-Service':'Bearer '+key,...(session?{Cookie:'comparacel_backend_session=valid'}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});}

test.before(async()=>{
 out=await mkdtemp(join(tmpdir(),'comparacel-admin-service-test-'));
 runtime=process.env.ADMIN_SERVICE_TEST_BUNDLE||out;
 if(!process.env.ADMIN_SERVICE_TEST_BUNDLE){execFileSync(process.execPath,['scripts/build-admin-integrations.mjs'],{env:{...process.env,ADMIN_BUILD_DIR:out},stdio:'pipe'});const {symlink}=await import('node:fs/promises');await symlink(join(process.cwd(),'node_modules'),join(out,'node_modules'),'dir');}
 await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));backendOrigin='http://127.0.0.1:'+backend.address().port;
 const reserve=createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));workerOrigin='http://127.0.0.1:'+port;
 child=spawn(process.execPath,[join(runtime,'server.cjs')],{env:{...process.env,NODE_ENV:'development',ADMIN_SERVICE_TOKEN:token,ADMIN_CACHE_TOKEN:cacheToken,ADMIN_SERVICE_PORT:String(port),ADMIN_CACHE_URL:backendOrigin+'/cache',ADMIN_STATE_DIR:out,LARAVEL_BACKEND_URL:backendOrigin,LARAVEL_API_TOKEN:backendToken,ADMIN_EMAILS:'owner@example.test',OPENSEARCH_ENABLED:'true',OPENSEARCH_URL:backendOrigin},stdio:['ignore','pipe','pipe']});child.stderr.on('data',chunk=>stderr+=chunk);
 await new Promise((resolve,reject)=>{child.stdout.on('data',()=>resolve());child.once('exit',code=>reject(new Error('Worker failed '+code+': '+stderr)));setTimeout(()=>reject(new Error('Worker startup timeout')),10000).unref();});
});
test.after(async()=>{child?.kill('SIGTERM');await new Promise(resolve=>backend.close(resolve));if(out)await rm(out,{recursive:true,force:true});});

test('service authentication does not replace the user session',async()=>{
 assert.equal((await request('products','GET',undefined,false,'wrong')).status,401);
 assert.equal((await request('products','GET',undefined,false)).status,401);
 assert.equal(commits,0);
});

test('all migrated route modules load without a Next server and enforce login',async()=>{
 const routes=JSON.parse(await readFile(join(runtime,'routes.json'),'utf8'));
 for(const route of routes){if(route==='seo/oauth/callback')continue;const path=route.replace('[id]','phone');const mod=await import('node:fs/promises');const source=await mod.readFile(join(runtime,'server/api/admin',route,'route.js'),'utf8');const method=['GET','POST','PATCH','DELETE'].find(verb=>source.includes('exports.'+verb+' = '+verb));assert.ok(method,route);const response=await request(path,method,method==='GET'?undefined:{},false);assert.equal(response.status,401,route+': '+await response.text());}
});

test('product update preserves affiliate identity, specs, audit and price history rules',async()=>{
 const catalog=await (await request('products')).json();const product=catalog.products[0];assert.equal(product.offers[0].price,123.45);
 const response=await request('products/phone','PATCH',{...product,name:'Samsung Galaxy S25 atualizado',description:'Nova descrição'});
 assert.equal(response.status,200,await response.clone().text());const result=await response.json();assert.equal(result.product.revision,3);assert.equal(store.get('products/phone').offers[0].url,'https://amazon.com.br/dp/B000000001?tag=original');assert.equal(store.get('products/phone').specs[0].value_number,8);assert.ok([...store.keys()].some(path=>path.startsWith('adminAudit/')));assert.ok([...store.keys()].some(path=>path.startsWith('catalogSearchQueue/')));assert.ok(cacheCalls>0);
 const stale=await request('products/phone','PATCH',{...product,name:'Stale edit'});assert.equal(stale.status,409);assert.equal(store.get('products/phone').name,'Samsung Galaxy S25 atualizado');
});

test('extension keys remain compatible and new articles remain drafts until explicitly published',async()=>{
 const key=await (await request('extension','POST',{})).json();assert.match(key.key,/^ccx_[a-f0-9]{64}$/);assert.equal(store.get('adminExtensionKeys/owner').hash.length,64);
 const response=await request('blog','POST',{slug:'guia-de-compra',title:'Guia de compra',description:'',introduction:'',category:'Guias',author:'',authorBio:'',sections:[],productIds:[],sources:[],coverUrl:'',coverAlt:'',status:'draft',reviewed:false,publishAt:'',revision:0});assert.equal(response.status,200,await response.clone().text());assert.equal(store.get('blogPosts/guia-de-compra').status,'draft');assert.equal(store.get('blogPosts/guia-de-compra').revision,1);
 assert.equal((await request('extension','DELETE',{})).status,200);assert.equal(store.has('adminExtensionKeys/owner'),false);
});
