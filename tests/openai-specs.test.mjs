import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const model=url(compile(await readFile('lib/admin-model.ts','utf8')));
const source=compile(await readFile('lib/openai-specs.ts','utf8')).replace('import "server-only";','').replace('"./admin-model"',JSON.stringify(model));
const {mergeSpecs,specVocabulary,researchProductSpecs,hasSpecValue}=await import(url(source));

const spec=(slug,name,value,extra={})=>({slug,name,group:'Tela',type:'text',value,unit:'',higherIsBetter:null,order:1,...extra});
const suggestion=(slug,name,value,extra={})=>({slug,name,group:'Tela',type:'text',value,unit:'',source:'https://fabricante.example/ficha',...extra});

test('merge never overwrites existing values and fills only empty ones',()=>{
 const current=[spec('tamanho-tela','Tamanho da tela','6,1"'),spec('resolucao','Resolução','—'),spec('taxa','Taxa de atualização','')];
 const {specs,added,filled}=mergeSpecs(current,[suggestion('tamanho-tela','Tamanho da tela','6,7"'),suggestion('resolucao','Resolução','2556 x 1179'),suggestion('outro-slug','Taxa de atualização','120 Hz'),suggestion('brilho','Brilho máximo','2000',{type:'number',unit:'nits'})]);
 assert.equal(specs.find(s=>s.slug==='tamanho-tela').value,'6,1"');
 assert.equal(specs.find(s=>s.slug==='resolucao').value,'2556 x 1179');
 assert.equal(specs.find(s=>s.slug==='taxa').value,'120 Hz','matched by name when the slug differs');
 assert.deepEqual(filled.map(c=>c.slug),['resolucao','taxa']);
 assert.deepEqual(added.map(c=>c.slug),['brilho']);
 const brilho=specs.find(s=>s.slug==='brilho');assert.equal(brilho.value,'2000');assert.equal(brilho.unit,'nits');assert.equal(brilho.order,2);
 assert.equal(specs.length,4);
});

test('merge reuses category vocabulary and rejects invalid typed values',()=>{
 const vocabulary=specVocabulary([{specs:[{keySlug:'bateria-mah',name:'Bateria',group:'Bateria',type:'number',unit:'mAh',higherIsBetter:true}]},{specs:[{keySlug:'bateria-mah',name:'Bateria',group:'Bateria',type:'number',unit:'mAh'}]}]);
 assert.equal(vocabulary[0].uses,2);
 const {specs,added}=mergeSpecs([],[suggestion('bateria-mah','Capacidade da bateria','4.500,5',{type:'text'}),suggestion('nfc','NFC','talvez',{type:'bool'}),suggestion('5g','5G','Sim',{type:'bool'}),suggestion('peso','Peso','não informado')],vocabulary);
 assert.deepEqual(added.map(c=>c.slug),['5g'],'number with thousands separator, invalid bool and empty text are skipped');
 assert.equal(specs[0].value,'true');
 const ok=mergeSpecs([],[suggestion('bateria-mah','x','3349,5')],vocabulary);
 assert.deepEqual({...ok.specs[0]},{slug:'bateria-mah',name:'Bateria',group:'Bateria',type:'number',value:'3349.5',unit:'mAh',higherIsBetter:true,order:1});
 assert.equal(hasSpecValue('N/A'),false);assert.equal(hasSpecValue('Sim'),true);
});

const complete=payload=>Response.json({status:'completed',output:[{type:'web_search_call'},{type:'message',content:[{type:'output_text',text:JSON.stringify(payload)}]}]});
const input={name:'Celular X 128 GB',brand:'Marca',category:'celulares',offerUrls:['https://loja.example/p','javascript:alert(1)'],current:[spec('tela','Tela','6,1"'),spec('cpu','Processador','')],vocabulary:[]};
const originalFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY,oldModel=process.env.OPENAI_MODEL,oldSpecs=process.env.OPENAI_SPECS_MODEL;
process.env.OPENAI_API_KEY='private-fixture';process.env.OPENAI_MODEL='gpt-5.4-mini';delete process.env.OPENAI_SPECS_MODEL;
try{
 await test('research uses web search with strict structured output and sanitizes sources',async()=>{
  globalThis.fetch=async(endpoint,options)=>{assert.equal(endpoint,'https://api.openai.com/v1/responses');assert.equal(options.headers.Authorization,'Bearer private-fixture');const body=JSON.parse(options.body);assert.equal(body.store,false);assert.deepEqual(body.tools,[{type:'web_search'}]);assert.equal(body.text.format.strict,true);assert(body.input.includes('Celular X 128 GB'));assert(body.input.includes('https://loja.example/p'));assert(!body.input.includes('javascript:'));assert(body.input.includes('"missingValues":[{"slug":"cpu"'));return complete({found:true,identity:'Celular X',specs:[{slug:'cpu',name:'Processador',group:'Desempenho',type:'text',value:'Chip Y',unit:'',source:'http://inseguro.example'}],sources:['https://fabricante.example','ftp://x'],notes:''});};
  const result=await researchProductSpecs(input);
  assert.equal(result.found,true);assert.equal(result.specs[0].value,'Chip Y');assert.equal(result.specs[0].source,'');assert.deepEqual(result.sources,['https://fabricante.example/']);assert.equal(result.model,'gpt-5.4-mini');
 });
 await test('an unconfirmed model returns no specs',async()=>{
  globalThis.fetch=async()=>complete({found:false,identity:'',specs:[{slug:'cpu',name:'Processador',group:'',type:'text',value:'Chute',unit:'',source:''}],sources:[],notes:'Há duas versões.'});
  const result=await researchProductSpecs(input);assert.equal(result.found,false);assert.deepEqual(result.specs,[]);
 });
 await test('quota, timeout and malformed responses fail without disclosing the key',async()=>{
  globalThis.fetch=async()=>Response.json({error:{message:'private-fixture'}},{status:429});await assert.rejects(researchProductSpecs(input),error=>error.status===429&&!error.message.includes('private-fixture'));
  globalThis.fetch=async()=>{throw new DOMException('private-fixture','TimeoutError');};await assert.rejects(researchProductSpecs(input),error=>error.status===504&&!error.message.includes('private-fixture'));
  for(const response of [{status:'incomplete'},{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'}]}]},{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"found":true}'}]}]}]){globalThis.fetch=async()=>Response.json(response);await assert.rejects(researchProductSpecs(input),error=>error.status===502);}
  delete process.env.OPENAI_API_KEY;await assert.rejects(researchProductSpecs(input),error=>error.status===503);process.env.OPENAI_API_KEY='private-fixture';
 });
}finally{globalThis.fetch=originalFetch;for(const [key,value]of Object.entries({OPENAI_API_KEY:oldKey,OPENAI_MODEL:oldModel,OPENAI_SPECS_MODEL:oldSpecs})){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
