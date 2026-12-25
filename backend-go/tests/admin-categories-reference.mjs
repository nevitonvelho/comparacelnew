import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import ts from 'typescript';
const url=code=>`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const model=url(compile(await readFile(resolve(import.meta.dirname,'../../lib/admin-model.ts'),'utf8')));
let code=compile(await readFile(resolve(import.meta.dirname,'../../server/api/admin/categories/route.ts'),'utf8'));
const replacements={
 '@/lib/http':url('export const ServerRequest=Request;export const ServerResponse={json:value=>value};'),
 '@/lib/server-cache':url('export const revalidatePath=()=>{};'),
 '@/lib/server-catalog':url('export const invalidateServerCatalog=()=>{};'),
 '@/lib/admin-model':model,
 '@/lib/firebase/admin':url('export const getAdminDatabase=()=>globalThis.categoryFixture.db;'),
 '@/lib/admin-api':url('export const adminHeaders={};export const requireAdministrator=async()=>globalThis.categoryFixture.actor;export const readAdminJson=async()=>globalThis.categoryFixture.input;export const adminFailure=error=>({error:error.message,status:error.status??500});'),
};
for(const [from,to] of Object.entries(replacements))code=code.replaceAll(JSON.stringify(from),JSON.stringify(to));
const route=await import(url(code));
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const output=[];
for(const row of JSON.parse(raw)){
 const docs=row.documents,writes=[];let counter=0;
 const ref=path=>({path,id:path.split('/').at(-1)});
 const snapshot=path=>({ref:ref(path),id:path.split('/').at(-1),exists:docs[path]!==undefined,data:()=>docs[path]});
 const collection=name=>({name,doc:id=>ref(name+'/'+(id??`generated-${++counter}`)),where:(field,op,value)=>({name,field,value,limit(n){this.maximum=n;return this;}})});
 const normalize=value=>value instanceof Date?{__comparacel_timestamp:value.toISOString()}:Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,normalize(v)])):value;
 const tx={get:async target=>target.path?snapshot(target.path):(()=>{const found=Object.keys(docs).filter(path=>path.startsWith(target.name+'/')&&path.split('/').length===2&&(!target.field||docs[path][target.field]===target.value)).sort().slice(0,target.maximum).map(snapshot);return {docs:found,empty:found.length===0};})(),getAll:async(...refs)=>refs.map(r=>snapshot(r.path)),create:(r,data)=>writes.push({path:r.path,operation:'create',data:normalize(data)}),update:(r,data)=>writes.push({path:r.path,operation:'update',data:normalize(data)}),set:(r,data)=>writes.push({path:r.path,operation:'set',data:normalize(data)})};
 const db={collection,doc:ref,runTransaction:fn=>fn(tx)};
 const RealDate=Date;globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[row.now]));}};
 globalThis.categoryFixture={db,input:row.input,actor:row.actor};
 const value=await route.POST({});globalThis.Date=RealDate;
 output.push({...value,writes:value.error?[]:writes});
}
process.stdout.write(JSON.stringify(output));
