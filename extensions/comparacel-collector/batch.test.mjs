import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = (await readFile(new URL('./batch.js', import.meta.url), 'utf8')).split('async function api(')[0];
function setup() {
 const context = { document: { querySelector: () => ({}) }, setTimeout: (fn) => fn() };
 vm.runInNewContext(source, context);
 return context;
}
const busy = () => new Error('Tabs cannot be edited right now (user may be dragging a tab).');
test('repete operação temporária e retorna sucesso sem pular o anúncio', async () => {
 const context = setup(); let attempts = 0;
 const result = await context.editTab(async () => { if (++attempts < 4) throw busy(); return { id: 42 }; });
 assert.equal(result.id, 42); assert.equal(attempts, 4);
});
test('bloqueio persistente sinaliza pausa e outros erros não são repetidos', async () => {
 const context = setup(); let attempts = 0;
 await assert.rejects(context.editTab(async () => { attempts++; throw busy(); }), (error) => error.tabBusy === true);
 assert.equal(attempts, 6);
 attempts = 0;
 await assert.rejects(context.editTab(async () => { attempts++; throw new Error('No tab with id'); }), /No tab/);
 assert.equal(attempts, 1);
});
test('recupera somente falhas de abas e preserva sucessos, revisões e itens pendentes', () => {
 const context = setup();
 const queue = [1, 2, 3, 4].map(id => ({ id, productId: "same-product", storeId: "mercadolivre", identity: `item-${id}`, offerUrl: `https://meli.la/${id}`, pageUrl: `https://mercadolivre.com.br/MLB-${id}` }));
 const state = { queue, index: 3, results: [{ ...queue[0], ok: true }, { ...queue[1], ok: false, error: busy().message }, { ...queue[2], ok: false, error: 'Outro anúncio' }] };
 assert.equal(context.recoverTabFailures(state), 1);
 assert.deepEqual(Array.from(state.queue, item => item.id), [1, 3, 2, 4]);
 assert.equal(state.index, 2);
 assert.deepEqual(Array.from(state.results, item => item.id), [1, 3]);
 assert.equal(context.recoverTabFailures(state), 0);
});

const collectSource=(await readFile(new URL('./batch.js',import.meta.url),'utf8')).split('async function collect(tabId) {')[1].split('async function refreshAffiliate(')[0];
function collector(responses,url='https://shopee.com.br/product/1207374375/22899385562') {
 let now=0,calls=0;
 const context={Date:{now:()=>now},pauseRequested:false,sleep:async ms=>{now+=ms;},chrome:{tabs:{get:async()=>({url,status:'complete'})},scripting:{executeScript:async options=>options.files?[]:[{result:responses[Math.min(calls++,responses.length-1)]}]}}};
 vm.runInNewContext('async function collect(tabId) {'+collectSource,context);
 return {context,calls:()=>calls};
}
test('Shopee espera além das três tentativas enquanto a página carrega',async()=>{
 const pending={error:'Aguarde a ficha do produto Shopee carregar antes de coletar.'};
 const capture={source:'shopee',price:1599};
 const run=collector([pending,pending,pending,pending,{capture}]);
 assert.deepEqual(await run.context.collect(1),capture);
 assert.equal(run.calls(),5);
});
test('Shopee pausa para escolher variação em vez de encerrar o item',async()=>{
 const run=collector([{error:'Selecione uma variação com preço único na Shopee antes de coletar.'}]);
 await assert.rejects(run.context.collect(1),error=>error.needsInteraction===true && /Continuar/.test(error.message));
 assert.equal(run.calls(),1);
});
test('Shopee preserva oferta pendente após timeout e reconhece login',async()=>{
 const run=collector([{error:'Não foi possível ler um preço único na Shopee. Aguarde o carregamento ou selecione a variação.'}]);
 await assert.rejects(run.context.collect(1),error=>error.readTimeout===true && !error.invalidPage && /45 segundos/.test(error.message));
 assert.equal(run.calls(),30);
 const login=collector([{error:'Faça login para visualizar o produto.'}]);
 await assert.rejects(login.context.collect(1),error=>error.blocked===true);
});
test('falta de estoque explícita continua retornando captura indisponível',async()=>{
 const capture={source:'shopee',price:null};
 const run=collector([{error:'O preço principal não está disponível: anúncio Shopee sem estoque.',unavailableCapture:capture}]);
 assert.deepEqual(await run.context.collect(1),capture);
 // Client-side prices get 12 seconds before an offer is considered without price.
 assert.equal(run.calls(),9);
});

test('repete falhas Shopee preservando outras lojas, sucessos e itens pendentes',()=>{
 const context=setup();
 const queue=[1,2,3,4,5].map(id=>({productId:String(id),source:id===2?'amazon':'shopee',storeId:'store',identity:String(id),offerUrl:`https://example.test/${id}`,pageUrl:`https://example.test/${id}`}));
 const state={queue,index:4,results:[{...queue[0],ok:false,error:'preço único'},{...queue[1],ok:false,error:'Outro erro'},{...queue[2],ok:true},{...queue[3],ok:false,error:'preço único'}]};
 assert.equal(context.recoverShopeeFailures(state),2);
 assert.equal(state.index,2);
 assert.deepEqual(Array.from(state.queue,i=>i.productId),['2','3','1','4','5']);
 assert.deepEqual(Array.from(state.results,i=>i.productId),['2','3']);
 assert.equal(context.recoverShopeeFailures(state),0);
});

test('Amazon e Mercado Livre aguardam preços que carregam depois das três primeiras leituras',async()=>{
 for(const url of ['https://www.amazon.com.br/dp/B012345678','https://www.mercadolivre.com.br/p/MLB123']){
  const pending={error:'O preço principal não está disponível.',unavailableCapture:{price:null}};
  const capture={price:299,pageUrl:url};
  const run=collector([pending,pending,pending,pending,{capture}],url);
  assert.deepEqual(await run.context.collect(1),capture);
  assert.equal(run.calls(),5);
 }
});
test('página que não carrega mantém o anúncio pendente para continuar',async()=>{
 const run=collector([{error:'Aguarde a página carregar.'}],'https://www.amazon.com.br/dp/B012345678');
 // A timeout is no evidence of missing stock: the offer must not be disabled.
 await assert.rejects(run.context.collect(1),error=>error.readTimeout===true && !error.invalidPage);
});

test('redirecionamento para listagem é separado sem pausar para interação',async()=>{
 const run=collector([{error:'Abra o anúncio individual.',invalidPage:true}],'https://lista.mercadolivre.com.br/liquidificador');
 await assert.rejects(run.context.collect(1),error=>error.invalidPage===true && !error.needsInteraction);
 assert.equal(run.calls(),1);
});

test('Amazon explicitamente indisponível segue imediatamente sem buscar afiliado',async()=>{
 const capture={source:'amazon',price:null,pageUrl:'https://www.amazon.com.br/dp/B012345678'};
 const run=collector([{explicitUnavailable:true,capture}],capture.pageUrl);
 assert.deepEqual(await run.context.collect(1),capture);
 assert.equal(run.calls(),1);
});
