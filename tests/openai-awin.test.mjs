import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const model=url(compile(await readFile('lib/admin-model.ts','utf8')));
const source=compile(await readFile('lib/awin-rag.ts','utf8')).replace('import "server-only";','').replace('"./admin-model"',JSON.stringify(model));
const {rankAwinCatalogMatches}=await import(url(source));
const rows=[{id:'feed-a',name:'Produto A 220V',brand:'Marca',ean:'12345678',mpn:'MODELO-A'}];
const retrieved=new Map([['feed-a',[{id:'product-a',name:'Produto A 220V'}]]]);
const complete=matches=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({matches})}]}]});
const originalFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY,oldModel=process.env.OPENAI_MODEL,oldAwin=process.env.OPENAI_AWIN_MODEL;
process.env.OPENAI_API_KEY='private-fixture';process.env.OPENAI_MODEL='gpt-5.4-mini';delete process.env.OPENAI_AWIN_MODEL;
try{
 await test('Awin uses private OpenAI structured output and only returns retrieved candidates',async()=>{
  globalThis.fetch=async(endpoint,options)=>{assert.equal(endpoint,'https://api.openai.com/v1/responses');assert.equal(options.headers.Authorization,'Bearer private-fixture');const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.deepEqual(body.text.format.schema.properties.matches.items.properties.productId.type,['string','null']);assert(body.input.includes('220V'));return complete([{feedProductId:'feed-a',productId:'product-a',confidence:0.95,reason:'Mesmo modelo e voltagem.'},{feedProductId:'feed-a',productId:'unknown',confidence:1,reason:'Inválido'},{feedProductId:'unknown',productId:'product-a',confidence:1,reason:'Inválido'}]);};
  assert.deepEqual(await rankAwinCatalogMatches(rows,retrieved),[{feedProductId:'feed-a',productId:'product-a',confidence:0.95,reason:'Mesmo modelo e voltagem.'}]);
 });
 await test('uncertain Awin results preserve null and keep explanations bounded',async()=>{
  globalThis.fetch=async()=>complete([{feedProductId:'feed-a',productId:null,confidence:0,reason:'x'.repeat(300)}]);
  const result=await rankAwinCatalogMatches(rows,retrieved);assert.equal(result[0].productId,null);assert.equal(result[0].confidence,0);assert.equal(result[0].reason.length,240);
 });
 await test('Awin rejects incomplete, refused and malformed responses without accepting a match',async()=>{
  for(const response of [{status:'incomplete'},{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'Denied'}]}]},{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"matches":null}'}]}]}]){
   globalThis.fetch=async()=>Response.json(response);await assert.rejects(rankAwinCatalogMatches(rows,retrieved),error=>error.status===502);
  }
 });
 await test('Awin quota and timeout failures do not disclose the key',async()=>{
  globalThis.fetch=async()=>Response.json({error:{message:'private-fixture'}},{status:429});await assert.rejects(rankAwinCatalogMatches(rows,retrieved),error=>error.status===429&&!error.message.includes('private-fixture'));
  globalThis.fetch=async()=>{throw new DOMException('private-fixture','TimeoutError');};await assert.rejects(rankAwinCatalogMatches(rows,retrieved),error=>error.status===504&&!error.message.includes('private-fixture'));
 });
}finally{globalThis.fetch=originalFetch;for(const [key,value]of Object.entries({OPENAI_API_KEY:oldKey,OPENAI_MODEL:oldModel,OPENAI_AWIN_MODEL:oldAwin})){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
