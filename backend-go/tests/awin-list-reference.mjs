import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import ts from 'typescript';
const dataURL=code=>`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const load=async(name,replacements={})=>{
 let code=ts.transpileModule(await readFile(resolve(import.meta.dirname,`../../lib/${name}.ts`),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of Object.entries(replacements))code=code.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return dataURL(code);
};
const admin=await load('admin-model'),model=await load('awin-model',{'./admin-model':admin});
const feedModel=await load('awin-feed-model',{'./admin-model':admin,'./awin-model':model});
const feed=await import(await load('awin-feed',{'server-only':dataURL(''),'./admin-model':admin,'./awin':dataURL('export const awinPublisherId=()=>"123";'),'./awin-feed-model':feedModel}));
process.env.AWIN_FEED_KEY='fixture_private_key';
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const output=[];
for(const row of JSON.parse(raw)){
 const state=globalThis.comparacelAwinFeeds;delete state.list;delete state.pendingList;state.products.clear();state.pending.clear();
 Date.now=()=>row.now;globalThis.fetch=async()=>new Response(row.text);
 try{output.push({value:await feed.readAwinFeeds(row.programmes)});}catch{output.push({error:true});}
}
process.stdout.write(JSON.stringify(output));
