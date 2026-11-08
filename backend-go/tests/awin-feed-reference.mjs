import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import ts from 'typescript';
const load=async(name,replacements={})=>{
 let code=ts.transpileModule(await readFile(resolve(import.meta.dirname,`../../lib/${name}.ts`),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of Object.entries(replacements)) code=code.replaceAll(JSON.stringify(from),JSON.stringify(to));
 return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
};
const admin=await load('admin-model');
const modelURL=await load('awin-model',{'./admin-model':admin});
const feed=await import(await load('awin-feed-model',{'./admin-model':admin,'./awin-model':modelURL}));
const model=await import(modelURL);
let input='';for await(const chunk of process.stdin) input+=chunk;
const output=JSON.parse(input).map(row=>{
 try {
  const value=row.action==='csv'?feed.parseAwinCsv(row.text,row.maximumRows??30000)
   :row.action==='product'?feed.awinFeedProduct(row.row,row.feed,row.programme,row.publisher)
   :row.action==='destination'?model.awinDestination(row.value,row.programme)
   :row.action==='link'?feed.awinFeedLink(row.value,row.programme,row.publisher,row.productId)
   :row.action==='tracking'?model.awinTrackingUrl(row.value,row.publisher,row.programme,row.destination)
   :row.action==='programme'?model.awinProgramme(row.value)
   :feed.awinFeedFresh(row.value,row.now);
  return {value};
 }catch{return {error:true};}
});
process.stdout.write(JSON.stringify(output));
