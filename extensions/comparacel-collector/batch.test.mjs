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

const collectSource=(await readFile(new URL('./batch.js',import.meta.url),'utf8')).split('async function collect(tabId, {early = false} = {}) {')[1].split('async function refreshAffiliate(')[0];
function collector(responses,url='https://shopee.com.br/product/1207374375/22899385562',status='complete') {
 let now=0,calls=0;
 const context={Date:{now:()=>now},pauseRequested:false,sleep:async ms=>{now+=ms;},chrome:{tabs:{get:async()=>({url,status})},scripting:{executeScript:async options=>options.files?[]:[{result:responses[Math.min(calls++,responses.length-1)]}]}}};
 vm.runInNewContext('async function collect(tabId, {early = false} = {}) {'+collectSource,context);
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

test('intercala as lojas mantendo a ordem de preço mais antigo em cada uma', () => {
 const context = setup();
 const queue = ['a1', 'a2', 'a3', 'm1', 's1', 'm2'].map(id => ({ id, source: { a: 'amazon', m: 'mercadolivre', s: 'shopee' }[id[0]] }));
 assert.deepEqual(Array.from(context.interleaveByStore(queue), item => item.id), ['a1', 'm1', 's1', 'a2', 'm2', 'a3']);
});

test('loja bloqueada descansa com espera crescente e cede a vez para outra loja', () => {
 const context = setup();
 const now = 1_000_000;
 assert.equal(context.coolStore('amazon', now), 5 * 60000);
 assert.equal(context.coolStore('amazon', now), 10 * 60000);
 for (let i = 0; i < 10; i++) context.coolStore('amazon', now);
 assert.equal(context.pickReadyItem({ index: 0, queue: [{ source: "amazon" }] }, now + 59 * 60000), false);
 const saved = { index: 1, queue: [{ id: 0, source: 'amazon' }, { id: 1, source: 'amazon' }, { id: 2, source: 'amazon' }, { id: 3, source: 'mercadolivre' }] };
 assert.equal(context.pickReadyItem(saved, now), true);
 assert.deepEqual(Array.from(saved.queue, item => item.id), [0, 3, 1, 2]);
 const blocked = { index: 0, queue: [{ id: 0, source: 'amazon' }] };
 assert.equal(context.pickReadyItem(blocked, now), false);
 assert.equal(context.pickReadyItem(blocked, now + 61 * 60000), true);
});

test('preço salvo sem afiliado renovado volta à fila em Repetir falhas de afiliado', () => {
 const context = setup();
 const queue = [1, 2, 3].map(id => ({ id, productId: `p${id}`, source: 'amazon', storeId: 'amazon', identity: `B00000000${id}`, offerUrl: `https://amzn.to/${id}`, pageUrl: `https://www.amazon.com.br/dp/B00000000${id}` }));
 const state = { queue, index: 3, results: [{ ...queue[0], ok: true }, { ...queue[1], ok: true, affiliateError: 'O anúncio não disponibilizou o botão de afiliados.' }, { ...queue[2], ok: false, transient: true, error: 'captcha' }] };
 assert.equal(context.recoverAffiliateFailures(state), 1);
 assert.deepEqual(Array.from(state.queue, item => item.id), [1, 3, 2]);
 assert.equal(state.index, 2);
 assert.equal(context.recoverTransientFailures(state), 1);
 assert.deepEqual(Array.from(state.queue, item => item.id), [1, 3, 2]);
 assert.equal(state.index, 1);
 assert.equal(state.results.length, 1);
});

test('leitura antecipada aceita só preço confirmado enquanto a página ainda carrega',async()=>{
 const capture={source:'mercadolivre',price:3444.54};
 const run=collector([{error:'O preço principal não está disponível.'},{capture}],'https://www.mercadolivre.com.br/p/MLB45776149','loading');
 assert.deepEqual(await run.context.collect(1,{early:true}),capture);
 assert.equal(run.calls(),2);
 const waiting=collector([{capture}],'https://www.mercadolivre.com.br/p/MLB45776149','loading');
 await assert.rejects(waiting.context.collect(1),error=>error.readTimeout===true);
 assert.equal(waiting.calls(),0);
});

test('fila antiga com Amazon continua só com as outras lojas',()=>{
 const start=source.indexOf('function dropRetiredStores'),end=source.indexOf('function recoverTabFailures');
 const context={marketplaceNames:{mercadolivre:1,shopee:1},allMarketplaces:['mercadolivre','shopee']};vm.runInNewContext(source.slice(start,end),context);
 const item=(id,store)=>({id,source:store}),saved={marketplaces:['amazon','mercadolivre'],index:2,tabId:7,queue:[item(1,'amazon'),item(2,'mercadolivre'),item(3,'amazon'),item(4,'mercadolivre')],results:[item(1,'amazon'),item(2,'mercadolivre')]};
 const next=JSON.parse(JSON.stringify(context.dropRetiredStores(saved)));
 assert.deepEqual([next.marketplaces,next.queue.map(i=>i.id),next.index,next.results.map(i=>i.id),next.cleanupPending],[['mercadolivre'],[2,4],1,[2],true]);
 const clean={marketplaces:['shopee'],queue:[item(1,'shopee')],index:0,results:[]};assert.equal(context.dropRetiredStores(clean),clean);assert.equal(context.dropRetiredStores(null),null);
});
