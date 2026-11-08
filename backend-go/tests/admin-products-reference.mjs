import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ts from 'typescript';
import { Timestamp } from 'firebase-admin/firestore';
import { AsyncLocalStorage } from 'node:async_hooks';
const moduleURL=async name=>{
 const source=await readFile(resolve(import.meta.dirname,`../../lib/${name}.ts`),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
};
const modelURL=await moduleURL('admin-model'),curationURL=await moduleURL('catalog-curation');
const model=await import(modelURL);
const curation=await import(curationURL);
const originalStore=await readFile(resolve(import.meta.dirname,'../../lib/admin-store.ts'),'utf8');
const storeCode=ts.transpileModule(originalStore,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
 .replace('"firebase-admin/firestore"',JSON.stringify(import.meta.resolve('firebase-admin/firestore')))
 .replace('"./category-settings"',JSON.stringify('data:text/javascript,export const readCategorySettings=()=>({});'))
 .replace('"./admin-model"',JSON.stringify(modelURL)).replace('"./catalog-curation"',JSON.stringify(curationURL));
const storeURL=`data:text/javascript;base64,${Buffer.from(storeCode).toString('base64')}`;
const store=await import(storeURL);
const statusSource=await readFile(resolve(import.meta.dirname,'../../lib/admin-product-status.ts'),'utf8');
const statusCode=ts.transpileModule(statusSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
 .replace('"firebase-admin/firestore"',JSON.stringify(import.meta.resolve('firebase-admin/firestore')))
 .replace('"./admin-model"',JSON.stringify(modelURL)).replace('"./catalog-curation"',JSON.stringify(curationURL)).replace('"./admin-store"',JSON.stringify(storeURL));
const status=await import(`data:text/javascript;base64,${Buffer.from(statusCode).toString('base64')}`);
const clocks=new AsyncLocalStorage(),systemNow=Date.now.bind(Date);Date.now=()=>clocks.getStore()??systemNow();
const hydrate=value=>Array.isArray(value)?value.map(hydrate):value&&typeof value==='object'?value.__comparacel_timestamp?Timestamp.fromDate(new Date(value.__comparacel_timestamp)):Object.fromEntries(Object.entries(value).map(([k,v])=>[k,hydrate(v)])):value;
const normalize=value=>value instanceof Timestamp?{__comparacel_timestamp:value.toDate().toISOString()}:Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,normalize(v)])):value;
async function save(row){
 const data=hydrate(row.documents),writes=[];let counter=0;
 const ref=path=>({path,id:path.split('/').at(-1)});
 const snapshot=path=>({ref:ref(path),id:path.split('/').at(-1),exists:data[path]!==undefined,data:()=>data[path]});
 const collection=name=>({doc:id=>ref(name+'/'+(id??`generated-${++counter}`)),where:(field,op,value)=>({collection:name,field,value,limit(n){this.maximum=n;return this;}})});
 const tx={
  get:async target=>target.collection?(()=>{const docs=Object.keys(data).filter(p=>p.startsWith(target.collection+'/')&&p.split('/').length===2&&data[p][target.field]===target.value).sort().slice(0,target.maximum).map(snapshot);return {docs,empty:docs.length===0,size:docs.length};})():snapshot(target.path),
  getAll:async(...refs)=>refs.map(r=>snapshot(r.path)),
  set:(r,value,options)=>writes.push({path:r.path,operation:options?.merge?'update':'set',data:normalize(value)}),
  update:(r,value)=>writes.push({path:r.path,operation:'update',data:normalize(value)}),
  create:(r,value)=>writes.push({path:r.path,operation:'create',data:normalize(value)}),
  delete:r=>writes.push({path:r.path,operation:'delete',data:{}}),
 };
 const db={collection,runTransaction:fn=>fn(tx)};
 const product=row.action==='reference'?await store.createAdminReference(db,row.actor,row.value,row.now)
  :row.action==='delete'?await store.deleteAdminProduct(db,row.actor,row.id,row.revision,row.now)
  :row.action==='status'?await clocks.run(row.now,()=>status.setAdminProductActive(db,row.actor,row.id,row.value))
  :await store.saveAdminProduct(db,row.actor,row.value,row.creating,row.now,row.source);
 return {value:normalize(product),writes};
}
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const rows=JSON.parse(raw);
console.log(JSON.stringify(await Promise.all(rows.map(async row=>{
 try {
  if(row.action==='curation')return {value:curation.curateCatalogProduct(row.name,row.category,row.strict)};
  if(['save','delete','status','reference'].includes(row.action))return await save(row);
  return {value:model.validateAdminProduct(row.value)};
 }catch(error){return {error:error.message,status:error.status||500};}
}))));
