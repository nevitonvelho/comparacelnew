import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import ts from 'typescript';
const dataURL=code=>`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const load=async(name,replacements={})=>{
 let code=ts.transpileModule(await readFile(resolve(import.meta.dirname,`../../lib/${name}.ts`),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of Object.entries(replacements)) code=code.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return dataURL(code);
};
const model=await load('admin-model'),curation=await load('catalog-curation');
const storeURL=await load('admin-store',{'firebase-admin/firestore':import.meta.resolve('firebase-admin/firestore'),'./admin-model':model,'./catalog-curation':curation,'./category-settings':dataURL('export const readCategorySettings=()=>({});')});
const store=await import(storeURL);
globalThis.awinFixture={};
globalThis.fixtureDTO=store.adminProductFromData;
const mockedStore=dataURL(`export const adminProductFromData=(id,data)=>globalThis.fixtureDTO(id,data);export const saveAdminProduct=async(db,actor,value,creating,now,source)=>{if(globalThis.awinFixture.saveError)throw Error('fixture');globalThis.awinFixture.saves.push({actor,value,source});};`);
const awin=dataURL('export const awinConfigured=()=>globalThis.awinFixture.enabled;export const readAwinProgrammes=async()=>globalThis.awinFixture.programmes;');
const feeds=dataURL('export const awinFeedConfigured=()=>globalThis.awinFixture.enabled;export const readAwinFeeds=async()=>globalThis.awinFixture.feeds;export const readAwinFeedProducts=async()=>{if(globalThis.awinFixture.feedError)throw Error("fixture feed error");return globalThis.awinFixture.products;};');
const sync=await import(await load('awin-sync',{'server-only':dataURL(''),'firebase-admin/firestore':dataURL('export const FieldPath={documentId:()=>"__name__"};'),'./admin-model':model,'./admin-store':mockedStore,'./awin':awin,'./awin-feed':feeds}));
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const results=[];
for(const row of JSON.parse(raw)){
 const f=globalThis.awinFixture={...row,saves:[]};const docs=structuredClone(row.documents);Date.now=()=>row.now;
 const snap=path=>({id:path.split('/').at(-1),exists:docs[path]!==undefined,data:()=>docs[path]});
 const db={
  doc:path=>({path,get:async()=>snap(path)}),
  runTransaction:async fn=>fn({get:async ref=>snap(ref.path),set:(ref,value)=>{docs[ref.path]=value;}}),
  collection:name=>({where:(field,op,value)=>({orderBy:()=>({get:async()=>({docs:Object.keys(docs).filter(path=>path.startsWith(name+'/')&&docs[path][field]===value).sort().map(snap)})})})}),
 };
 try{const value=await sync.syncAwinOffers(db);results.push({value,saves:f.saves,cursors:docs['adminAwinFeedSync/job']?.cursors??{}});}catch{results.push({error:true,saves:f.saves,cursors:docs['adminAwinFeedSync/job']?.cursors??{}});}
}
process.stdout.write(JSON.stringify(results));
