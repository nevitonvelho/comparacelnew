'use strict';
const {createServer}=require('node:http');
const {timingSafeEqual}=require('node:crypto');
const {AsyncLocalStorage}=require('node:async_hooks');
const Module=require('node:module');
const {join}=require('node:path');
const context=new AsyncLocalStorage();
const {ServerRequest}=require('./lib/http.js');
const originalLoad=Module._load;
Module._load=function(name,parent,isMain){
 if(name==='server-only')return {};
 if(name==='comparacel:public-cache')return {cache:fn=>fn,unstable_cache:fn=>fn,revalidatePath:()=>{const state=context.getStore();if(state)state.dirty=true;},revalidateTag:()=>{const state=context.getStore();if(state)state.dirty=true;}};
 return originalLoad.call(this,name,parent,isMain);
};
const routes=require('./routes.json').sort((a,b)=>Number(a.includes('['))-Number(b.includes('['))||b.length-a.length);
const token=process.env.ADMIN_SERVICE_TOKEN||'';
if(token.length<40)throw new Error('Configure ADMIN_SERVICE_TOKEN');
const fs=require('node:fs');
const stateFile=join(process.env.ADMIN_STATE_DIR||__dirname,'cache-pending');
let invalidationPending=fs.existsSync(stateFile),generation=0;
function markDirty(){generation++;invalidationPending=true;try{fs.writeFileSync(stateFile,String(generation),{mode:0o600});}catch{console.error('Could not persist public cache refresh');}}
async function invalidate(){
 if(!invalidationPending)return;
 const captured=generation;
 try{const response=await fetch(process.env.ADMIN_CACHE_URL||'https://comparacel.com.br/api/internal/catalog-cache',{method:'POST',headers:{Authorization:`Bearer ${process.env.ADMIN_CACHE_TOKEN||''}`},signal:AbortSignal.timeout(15000),redirect:'error'});if(response.ok&&generation===captured){invalidationPending=false;try{fs.unlinkSync(stateFile);}catch{}}else console.error('Public cache refresh pending',response.status);}catch{console.error('Public cache refresh pending');}
}
function authorized(value){const supplied=Buffer.from(value||''),expected=Buffer.from(`Bearer ${token}`);return supplied.length===expected.length&&timingSafeEqual(supplied,expected);}
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store, private');
 if(!authorized(req.headers['x-admin-service'])){res.writeHead(401);res.end();return;}
 const url=new URL(req.url,'https://comparacel.com.br');
 if(url.pathname==='/health'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}');return;}
 const path=url.pathname.replace(/^\/api\/admin\//,'');let selected=null,params={};
 for(const route of routes){const parts=route.split('/'),actual=path.split('/');if(parts.length!==actual.length)continue;const candidate={};if(parts.every((p,i)=>p==='[id]'?(candidate.id=actual[i],/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(actual[i])&&actual[i].length<=400):p===actual[i])){selected=route;params=candidate;break;}}
 if(!selected){res.writeHead(404);res.end();return;}
 try{
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>6000000){res.writeHead(413);res.end();return;}chunks.push(chunk);}
  const headers=new Headers({'Host':'comparacel.com.br','Origin':'https://comparacel.com.br'});
  for(const key of ['cookie','content-type','accept'])if(req.headers[key])headers.set(key,req.headers[key]);
  const request=new ServerRequest(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
  const handler=require(join(__dirname,'server/api/admin',selected,'route.js'))[req.method];
  if(!handler){res.writeHead(405);res.end();return;}
  await context.run({dirty:false},async()=>{
   const response=await handler(request,{params:Promise.resolve(params)});
   if(context.getStore().dirty){markDirty();await invalidate();}
   res.statusCode=response.status;for(const [key,value]of response.headers)if(key!=='set-cookie')res.setHeader(key,value);
   const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);
   const bytes=Buffer.from(await response.arrayBuffer());res.end(bytes);
  });
 }catch(error){console.error('Admin integration operation failed',error?.name||'Error');if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Não foi possível concluir a operação. Tente novamente."}');}
});
setInterval(invalidate,10000).unref();
server.requestTimeout=240000;server.headersTimeout=15000;server.listen(Number(process.env.ADMIN_SERVICE_PORT||3011),'127.0.0.1',()=>console.log('Admin integrations service ready'));
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
