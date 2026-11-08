import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const model=url(compile(await readFile('lib/admin-model.ts','utf8')));
const workbench=url(compile(await readFile('lib/seo-workbench.ts','utf8')).replace('"./admin-model"',JSON.stringify(model)));
const source=compile(await readFile('lib/openai-seo.ts','utf8')).replace('import "server-only";','').replace('"./admin-model"',JSON.stringify(model)).replace('"./seo-workbench"',JSON.stringify(workbench));
const {generateSeoSuggestion}=await import(url(source));
const fields={title:'Produto: ficha técnica',metaDescription:'Descrição factual da ficha para ajudar a comparação de especificações do produto cadastrado.',description:'Conteúdo factual em texto simples para revisar antes de publicar.',tags:['Tela']};
const original=globalThis.fetch;
const previousKey=process.env.OPENAI_API_KEY;
const previousModel=process.env.OPENAI_MODEL;
process.env.OPENAI_API_KEY='test-secret';process.env.OPENAI_MODEL='gpt-5.4-mini';
const mockCandidate=(value,finishReason='STOP')=>Response.json({status:finishReason==='STOP'?'completed':'incomplete',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]});
try {
 await test('OpenAI sends credentials only in headers and validates structured output',async()=>{
  globalThis.fetch=async(endpoint,options)=>{assert(!endpoint.includes('test-secret'));assert.equal(options.headers.Authorization,'Bearer test-secret');assert.equal(options.cache,'no-store');const body=JSON.parse(options.body);assert.equal(body.text.format.type,'json_schema');return mockCandidate(fields);};
  const result=await generateSeoSuggestion({products:[]},fields,[]);assert.deepEqual(result.fields,fields);
 });
 await test('OpenAI requests and preserves structured editorial sections and vetted internal links',async()=>{
  const complete={...fields,focusKeyword:'Produto teste',imageAlts:['Produto teste'],sections:[{heading:'Como escolher',body:'Compare os dados disponíveis na ficha.'}],internalLinks:[{path:'/catalogo',label:'Ver catálogo'}]};
  globalThis.fetch=async(endpoint,options)=>{const body=JSON.parse(options.body);assert(body.text.format.schema.required.includes('sections'));assert(body.text.format.schema.required.includes('internalLinks'));assert(body.input.includes('facts.allowedLinks'));return mockCandidate(complete);};
  const result=await generateSeoSuggestion({allowedLinks:[{path:'/catalogo',label:'Ver catálogo'}]},fields,[]);assert.deepEqual(result.fields,complete);
 });
 await test('OpenAI uses low reasoning and bounded output for interactive generation',async()=>{
  process.env.OPENAI_MODEL='gpt-5.4-mini';
  globalThis.fetch=async(endpoint,options)=>{const body=JSON.parse(options.body);assert.equal(body.reasoning.effort,'low');assert.equal(body.max_output_tokens,8192);return mockCandidate(fields);};
  await generateSeoSuggestion({},fields,[]);process.env.OPENAI_MODEL='gpt-5.4-mini';
 });
 await test('OpenAI refuses incomplete output and unsafe fields without returning a draft',async()=>{
  for(const [value,reason] of [[fields,'MAX_TOKENS'],[{...fields,description:'<script>unsafe</script>'},'STOP'],[{...fields,title:''},'STOP']]){
   globalThis.fetch=async()=>mockCandidate(value,reason);await assert.rejects(generateSeoSuggestion({},fields,[]),error=>error.status===502);
  }
 });
 await test('OpenAI repairs missing keyword terms before returning the suggestion',async()=>{
  const facts={products:[{name:'Electrolux LEC15'}]};
  const bad={...fields,focusKeyword:'Electrolux LEC15'};
  const good={...bad,title:'Electrolux LEC15: ficha técnica',metaDescription:'Confira a ficha da Electrolux LEC15 e compare as informações cadastradas para orientar sua escolha.',description:'A Electrolux LEC15 pode ser comparada pela ficha técnica disponível. '.repeat(4).trim(),imageAlts:['Electrolux LEC15'],sections:[{heading:'Como comparar',body:'Confira as informações cadastradas.'}],internalLinks:[{path:'/catalogo',label:'Ver catálogo'}]};
  let calls=0;
  globalThis.fetch=async(endpoint,options)=>{calls++;const prompt=JSON.parse(options.body).input;if(calls===2){assert(prompt.includes('validationFeedback'));assert(prompt.includes('previousSuggestion'));}return mockCandidate(calls===1?bad:good);};
  const result=await generateSeoSuggestion(facts,fields,[]);assert.equal(calls,2);assert.deepEqual(result.fields,good);
 });
 await test('unresolved keyword issues never return a draft after the bounded retry',async()=>{
  let calls=0;globalThis.fetch=async()=>{calls++;return mockCandidate({...fields,focusKeyword:'Electrolux LEC15'});};
  await assert.rejects(generateSeoSuggestion({products:[{name:'Electrolux LEC15'}]},fields,[]),error=>error.status===502&&error.message.includes('revisão automática'));
  assert.equal(calls,3);
 });
 await test('overlong titles are repaired automatically with actionable validation feedback',async()=>{
  let calls=0;
  globalThis.fetch=async(endpoint,options)=>{calls++;const body=JSON.parse(options.body);assert.equal(body.text.format.schema.properties.title.maxLength,65);assert.equal(body.text.format.schema.properties.tags.maxItems,8);if(calls===2)assert(body.input.includes('title: use texto simples'));return mockCandidate(calls===1?{...fields,title:'x'.repeat(71)}:fields);};
  const result=await generateSeoSuggestion({},fields,[]);assert.equal(calls,2);assert.deepEqual(result.fields,fields);
 });
 await test('a keyword repair that overflows the title receives another length repair before returning',async()=>{
  const complete={...fields,title:'Electrolux LEC15: ficha técnica',focusKeyword:'Electrolux LEC15',metaDescription:'Confira a ficha da Electrolux LEC15 e compare as informações cadastradas para orientar sua escolha.',description:'A Electrolux LEC15 pode ser comparada pela ficha técnica disponível. '.repeat(4).trim(),imageAlts:['Electrolux LEC15'],sections:[{heading:'Como comparar',body:'Confira as informações cadastradas.'}],internalLinks:[{path:'/catalogo',label:'Ver catálogo'}]};
  let calls=0;
  globalThis.fetch=async()=>{calls++;return mockCandidate(calls===1?{...complete,title:fields.title}:calls===2?{...complete,title:complete.title+'x'.repeat(71-complete.title.length)}:complete);};
  const result=await generateSeoSuggestion({products:[{name:'Electrolux LEC15'}],allowedLinks:[{path:'/catalogo'}]},fields,[]);
  assert.equal(calls,3);assert.deepEqual(result.fields,complete);
 });
 await test('persistently oversized fields report the failing field without accepting or truncating text',async()=>{
  let calls=0;globalThis.fetch=async()=>{calls++;return mockCandidate({...fields,title:'x'.repeat(71)});};
  await assert.rejects(generateSeoSuggestion({},fields,[]),error=>error.status===502&&error.message.includes('title:')&&error.message.includes('70 caracteres'));
  assert.equal(calls,3);
 });
 await test('provider errors and timeouts never expose the credential',async()=>{
  globalThis.fetch=async()=>Response.json({error:{message:'test-secret'}},{status:429});
  await assert.rejects(generateSeoSuggestion({},fields,[]),error=>error.status===502&&!error.message.includes('test-secret'));
  globalThis.fetch=async()=>{throw new DOMException('test-secret','TimeoutError');};
  await assert.rejects(generateSeoSuggestion({},fields,[]),error=>error.status===504&&!error.message.includes('test-secret'));
  globalThis.fetch=async()=>{throw new Error('test-secret');};
  await assert.rejects(generateSeoSuggestion({},fields,[]),error=>error.status===502&&!error.message.includes('test-secret'));
 });
} finally {
 globalThis.fetch=original;
 if(previousKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previousKey;
 if(previousModel===undefined)delete process.env.OPENAI_MODEL;else process.env.OPENAI_MODEL=previousModel;
}
