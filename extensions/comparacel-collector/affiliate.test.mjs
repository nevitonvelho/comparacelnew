import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('./affiliate.js', import.meta.url), 'utf8');
const href = 'https://www.mercadolivre.com.br/star-fox/p/MLB70072656?pdp_filters=item_id%3AMLB5276810521';
function setup({ open = false, host = 'www.mercadolivre.com.br', value = 'https://meli.la/2WwQ9ea' } = {}) {
 const field = { value, getClientRects: () => [1] };
 const dialog = { textContent: 'Gerar link / ID de produto', getClientRects: () => [1], querySelectorAll: () => [field] };
 let clicked = 0;
 const share = { parentElement: {tagName:'HEADER',textContent:'Afiliados Métricas Configurações Compartilhar'}, textContent: 'Compartilhar', getClientRects: () => [1], click() { open = true; clicked++; } };
 const context = { location: { hostname: host, href }, URL, Date, setTimeout, document: { querySelectorAll(selector) { return selector.includes('dialog') ? (open ? [dialog] : []) : [share]; } } };
 vm.runInNewContext(source, context);
 return { context, clicks: () => clicked };
}
test('abre Compartilhar e lê o link gerado pelo portal', async () => {
 const { context, clicks } = setup();
 assert.equal(await context.comprarJogoGetAffiliateLink(href), 'https://meli.la/2WwQ9ea');
 assert.equal(clicks(), 1);
});
test('aproveita o painel aberto sem clicar novamente', async () => {
 const { context, clicks } = setup({ open: true });
 assert.equal(await context.comprarJogoGetAffiliateLink(href), 'https://meli.la/2WwQ9ea');
 assert.equal(clicks(), 0);
});
test('recusa outra loja e página diferente do produto lido', async () => {
 await assert.rejects(setup({ host: 'example.com' }).context.comprarJogoGetAffiliateLink(href), /Mercado Livre/);
 await assert.rejects(setup().context.comprarJogoGetAffiliateLink(href + '&other=1'), /página mudou/);
});
test('recusa domínio falso e link sem HTTPS', async () => {
 for (const value of ['https://meli.la.example.com/fake', 'http://meli.la/fake', 'https://user:pass@meli.la/fake']) {
  const { context } = setup({ open: true, value });
  let tick = 0;
  context.Date = { now: () => tick++ === 0 ? 0 : tick === 2 ? 1 : 31000 };
  context.setTimeout = (fn) => fn();
  await assert.rejects(context.comprarJogoGetAffiliateLink(href), /Não consegui obter/);
 }
});

test('waits for the affiliate toolbar before opening Share',async()=>{
 const {context,clicks}=setup();let now=0;
 const query=context.document.querySelectorAll.bind(context.document);
 context.document.querySelectorAll=selector=>selector.includes('dialog')?query(selector):(now<750?[]:query(selector));
 context.Date={now:()=>now};context.setTimeout=fn=>{now+=250;fn();};
 assert.equal(await context.comprarJogoGetAffiliateLink(href),'https://meli.la/2WwQ9ea');
 assert(now>=750);assert.equal(clicks(),1);
});

test('does not close a genuine affiliate popup with an ordinary share heading',async()=>{
 const {context,clicks}=setup({open:true});
 context.document.querySelectorAll('dialog')[0].textContent='Compartilhe este produto';
 assert.equal(await context.comprarJogoGetAffiliateLink(href),'https://meli.la/2WwQ9ea');
 assert.equal(clicks(),0,'valid meli.la field is recognized without closing or reopening the popup');
});

test('missing affiliate toolbar returns a skippable result after a bounded wait',async()=>{
 const {context}=setup();let now=0;
 context.document.querySelectorAll=()=>[];
 context.Date={now:()=>now};context.setTimeout=fn=>{now+=250;fn();};
 await assert.rejects(context.comprarJogoGetAffiliateLink(href),error=>error.code==='AFFILIATE_UNAVAILABLE');
 assert.equal(now,12000);
});
