import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const adminUrl = url(compile(await readFile('lib/admin-model.ts', 'utf8')));
const apiUrl = url(compile(await readFile('lib/amazon-creators.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)));
const { keepAmazonPixPrice, readAmazonApiPrice, fetchAmazonApiPrice, amazonApiConfigured } = await import(apiUrl);
const ASIN = 'B012345678', env = { AMAZON_CREATORS_CLIENT_ID: 'id', AMAZON_CREATORS_CLIENT_SECRET: 'segredo', AMAZON_PARTNER_TAG: 'loja-20' };
const listing = change => ({ isBuyBoxWinner: true, condition: { value: 'New' }, availability: { type: 'IN_STOCK' }, price: { money: { amount: 459.9, currency: 'BRL' } }, violatesMAP: false, ...change });
const body = (change, asin = ASIN) => ({ itemsResult: { items: [{ asin: 'B000000000', offersV2: { listings: [listing({ price: { money: { amount: 1, currency: 'BRL' } } })] } }, { asin, offersV2: { listings: [listing(change)] } }] } });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });

test('Amazon API accepts only a confirmed price of the requested new product', () => {
  assert.deepEqual(readAmazonApiPrice(body(), ASIN), { price: 459.9, reason: '' });
  assert.equal(readAmazonApiPrice(body({ availability: { type: 'LEADTIME' } }), ASIN).price, 459.9);
  for (const [type, unfeatured] of [['OUT_OF_STOCK', true], ['UNAVAILABLE', true], ['PREORDER', false], ['AVAILABLE_DATE', false]]) assert.equal(readAmazonApiPrice(body({ availability: { type } }), ASIN).unfeatured, unfeatured);
  assert.equal(readAmazonApiPrice(body({ dealDetails: { accessType: 'PRIME_EXCLUSIVE' } }), ASIN).unfeatured, false);
  for (const change of [{ availability: { type: 'OUT_OF_STOCK' }, price: undefined }, { availability: { type: 'PREORDER' } }, { condition: { value: 'Used' } }, { condition: undefined }, { isBuyBoxWinner: false }, { type: 'SUBSCRIBE_AND_SAVE' }, { dealDetails: { accessType: 'PRIME_EXCLUSIVE' } }, { violatesMAP: true }, { price: { money: { amount: 10, currency: 'USD' } } }, { price: { money: { amount: 0, currency: 'BRL' } } }]) {
    const result = readAmazonApiPrice(body(change), ASIN);
    assert.equal(result.price, null); assert.ok(result.reason);
  }
  for (const value of [null, {}, body({}, 'B999999999'), { errors: [{ code: 'ItemNotAccessible' }] }]) assert.equal(readAmazonApiPrice(value, ASIN).price, null);
});

test('Amazon API reuses the token, renews it once and never exposes the secret', async () => {
  const original = globalThis.fetch, saved = { ...process.env };
  try {
    for (const name of Object.keys(env)) delete process.env[name];
    assert.equal(amazonApiConfigured(), false); await assert.rejects(fetchAmazonApiPrice(ASIN), /não configurada/);
    Object.assign(process.env, env);
    let tokens = 0, items = 0, reply = () => json(body());
    globalThis.fetch = async (address, options) => {
      if (String(address).includes('/auth/o2/token')) { tokens++; return json({ access_token: `t${tokens}`, expires_in: 3600 }); }
      items++; assert.equal(options.headers.Authorization, `Bearer t${tokens}`); assert.deepEqual(JSON.parse(options.body).itemIds, [ASIN]); return reply();
    };
    assert.equal((await fetchAmazonApiPrice(ASIN)).price, 459.9); await fetchAmazonApiPrice(ASIN); assert.equal(tokens, 1);
    reply = () => tokens === 1 ? json({ reason: 'TokenExpired' }, 401) : json(body());
    assert.equal((await fetchAmazonApiPrice(ASIN)).price, 459.9); assert.equal(tokens, 2);
    items = 0; reply = () => json({ reason: 'InvalidToken' }, 401);
    await assert.rejects(fetchAmazonApiPrice(ASIN), /InvalidToken/); assert.equal(items, 2);
    reply = () => json({ type: 'AccessDeniedException', reason: 'AssociateNotEligible' }, 403);
    await assert.rejects(fetchAmazonApiPrice(ASIN), error => /403, AssociateNotEligible/.test(error.message) && !error.message.includes('segredo'));
    reply = () => json({}, 404); assert.equal((await fetchAmazonApiPrice(ASIN)).price, null);
    reply = () => { throw new Error('segredo'); }; await assert.rejects(fetchAmazonApiPrice(ASIN), error => !error.message.includes('segredo'));
  } finally { globalThis.fetch = original; process.env = saved; }
});

test('Price route uses the API first and keeps the page as a guarded fallback', async () => {
  const state = globalThis.amazonRoute = {};
  const stub = {
    'mercado-browser-price': 'export const fetchMercadoBrowserPrice=()=>{};', 'mercado-price-cache': 'export const readMercadoPriceCache=()=>{},writeMercadoPriceCache=()=>{};',
    http: 'export const ServerResponse={json:(body,init)=>({body,status:init?.status??200})};',
    'admin-api': 'export const adminHeaders={},requireAdministrator=async()=>({uid:"u"}),readAdminJson=async()=>({offerId:"o"}),adminFailure=error=>({error});',
    'firebase/admin': `const s=globalThis.amazonRoute;const ref=path=>({path,get:async()=>({data:()=>path.startsWith("products/")?{offers:[{id:"o",storeId:"amazon",external_id:s.externalId,url:s.url,priceCents:100}]}:path.startsWith("stores/")?{name:s.store??"Amazon"}:path.startsWith("adminPriceSourceStatus/")?{blockedUntil:s.blocked?Date.now()+60000:0}:{}}),set:async()=>{s.guarded=true}});
      export const getAdminDatabase=()=>({doc:ref,runTransaction:fn=>fn({get:async r=>r.get(),set(){},update(){}})});`,
    'admin-import-amazon': 'export const fetchAmazonProduct=async()=>{const s=globalThis.amazonRoute;s.pages++;return {price:s.page,attempts:1}};',
    'amazon-buying-options': 'export const fetchAmazonBuyingOptions=async()=>{const s=globalThis.amazonRoute;s.looked++;if(s.options==null)throw new Error("x");return {price:s.options,none:false}};',
    'amazon-creators': 'export const keepAmazonPixPrice=price=>price,amazonApiConfigured=()=>globalThis.amazonRoute.configured,fetchAmazonApiPrice=async asin=>{const s=globalThis.amazonRoute;s.asins.push(asin);return s.api()};',
    'admin-import-mercado-api': 'export const fetchMercadoApiProduct=()=>{};', 'mercado-token': 'export const getMercadoToken=()=>{};',
    'admin-price-update': 'export const saveRefreshedPrice=async(...a)=>{globalThis.amazonRoute.saved.push(a[5]);return {changed:true,message:"ok"}};',
    'server-catalog': 'export const invalidateServerCatalog=()=>{};', 'server-cache': 'export const revalidatePath=()=>{};',
  };
  const modelUrl = url(compile(await readFile('lib/admin-import-model.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)));
  const guardUrl = url(compile(await readFile('lib/admin-price-guard.ts', 'utf8')));
  const shopeeUrl = url(compile(await readFile('lib/shopee-affiliate.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)));
  const source = compile(await readFile('server/api/admin/products/[id]/price/route.ts', 'utf8')).replace(/"@\/lib\/([^"]+)"/g, (_, name) => JSON.stringify({ 'admin-model': adminUrl, 'admin-import-model': modelUrl, 'admin-price-guard': guardUrl, 'shopee-affiliate': shopeeUrl }[name] ?? url(stub[name])));
  const { POST } = await import(url(source));
  const run = async change => { Object.assign(state, { configured: true, blocked: false, externalId: '', url: `https://www.amazon.com.br/dp/${ASIN}?tag=loja-20`, api: () => ({ price: 90, reason: '' }), page: 80, pages: 0, looked: 0, options: null, asins: [], saved: [] }, change); return POST({}, { params: Promise.resolve({ id: 'p' }) }); };
  const none = () => ({ price: null, reason: 'sem estoque confirmado' });
  assert.match((await run({})).body.message, /Fonte: API da Amazon/); assert.deepEqual([state.saved, state.pages], [[90], 0]);
  await run({ blocked: true }); assert.deepEqual([state.saved, state.pages], [[90], 0]);
  await run({ url: 'https://amzn.to/abc', externalId: ASIN }); assert.deepEqual([state.asins, state.saved], [[ASIN], [90]]);
  await run({ url: 'https://amzn.to/abc' }); assert.deepEqual([state.asins, state.saved], [[], [80]]);
  assert.match((await run({ api: none })).body.message, /conferido na página/); assert.deepEqual(state.saved, [80]);
  await run({ api: () => { throw new Error('x'); } }); assert.deepEqual(state.saved, [80]);
  assert.match((await run({ api: none, options: 70 })).body.message, /opções de compra/); assert.deepEqual([state.saved, state.pages], [[70], 0]);
  await run({ configured: false }); assert.deepEqual([state.asins, state.saved], [[], [80]]);
  for (const change of [{ api: none }, { configured: false }]) { const result = await run({ ...change, blocked: true }); assert.equal(result.body.blocked, true); assert.deepEqual([state.saved, state.pages], [[], 0]); }
  // Shopee uses its own API, without the page guard, and keeps the price when nothing is confirmed.
  const original = globalThis.fetch;
  Object.assign(process.env, { SHOPEE_AFFILIATE_APP_ID: '1', SHOPEE_AFFILIATE_SECRET: 's' });
  try {
    const shopee = { store: 'Shopee', url: 'https://s.shopee.com.br/x', externalId: 'SHP10-20', blocked: true };
    const reply = (min, max, productName) => { globalThis.fetch = async () => Response.json({ data: { o0: { nodes: [{ itemId: 20, shopId: 10, productName, priceMin: min, priceMax: max }] } } }); };
    reply('1.2', '1.2'); assert.match((await run(shopee)).body.message, /API da Shopee/); assert.deepEqual([state.saved, state.pages, state.asins], [[1.2], 0, []]);
    reply('1.2', '1.5'); assert.match((await run(shopee)).body.message, /a partir de/); assert.deepEqual(state.saved, [1.2]);
    reply('1.2', '1.5', 'Celular 128GB/256GB'); assert.equal((await run(shopee)).body.skipped, true); assert.deepEqual(state.saved, []);
  } finally { globalThis.fetch = original; delete process.env.SHOPEE_AFFILIATE_APP_ID; delete process.env.SHOPEE_AFFILIATE_SECRET; }
  delete globalThis.amazonRoute;
});

test('Scheduled sync saves confirmed prices only, in groups of ten, without rewriting recent checks', async () => {
  const state = globalThis.amazonSync = {};
  const stamp = ms => ({ toMillis: () => ms }), now = 1_800_000_000_000, hour = 3600000;
  const creators = url('export const keepAmazonPixPrice=(price,cents)=>price===10.53&&cents===1000?10:price;export const fetchAmazonApiPrices=async asins=>{const s=globalThis.amazonSync;s.calls.push(asins);if(s.failures-->0)throw new Error("x");return new Map(asins.map(a=>[a,{price:s.prices[a]??null,reason:"",unfeatured:a in s.options}]))};');
  const options = url(`import {AdminError} from ${JSON.stringify(adminUrl)};export const fetchAmazonBuyingOptions=async a=>{const s=globalThis.amazonSync;s.looked.push(a);const o=s.options[a];if(typeof o==="string")throw new AdminError(o,502);return o};`);
  const substitute = url(`export const findAmazonSubstitute=async(db,id)=>globalThis.amazonSync.substitutes[id]??null,replaceAmazonListing=async(db,id,offer,link,item)=>{globalThis.amazonSync.replaced.push([id,offer,item.asin])};`);
  const guard = url(compile(await readFile('lib/admin-price-guard.ts', 'utf8')));
  const update = url(`import {AdminError} from ${JSON.stringify(adminUrl)};export const saveRefreshedPrice=async(db,actor,id,offerId,link,price,cents,condition,source)=>{const s=globalThis.amazonSync;if(s.conflict===id)throw new AdminError("mudou",409);s.saved.push([id,offerId,price,cents,actor.uid,source])};`);
  const { syncAmazonPrices, amazonOfferAsin } = await import(url(compile(await readFile('lib/amazon-price-sync.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)).replace('"./admin-price-update"', JSON.stringify(update)).replace('"./amazon-creators"', JSON.stringify(creators)).replace('"./amazon-buying-options"', JSON.stringify(options)).replace('"./amazon-substitute"', JSON.stringify(substitute)).replace('"./admin-price-guard"', JSON.stringify(guard))));
  assert.equal(amazonOfferAsin({ url: 'https://amzn.to/x', external_id: 'b012345678' }), ASIN);
  assert.equal(amazonOfferAsin({ url: `https://www.amazon.com.br/dp/${ASIN}?tag=a`, external_id: 'B999999999' }), ASIN);
  for (const offer of [{ url: `https://amazon.com.br.evil.test/dp/${ASIN}` }, { url: 'https://meli.la/x', external_id: ASIN }, { url: 'https://amzn.to/x' }, {}]) assert.equal(amazonOfferAsin(offer), '');
  const product = (id, asin, change = {}, data = {}) => ({ id, data: () => ({ isActive: true, offers: [{ id: 'ml', url: 'https://meli.la/x', priceCents: 1 }, { id: 'a', url: `https://www.amazon.com.br/dp/${asin}`, priceCents: 1000, is_available: true, priceCheckedAt: stamp(now - hour), ...change }], ...data }) });
  const docs = [product('mudou', 'B000000001'), product('igual-recente', 'B000000002'), product('igual-antigo', 'B000000003', { priceCheckedAt: stamp(now - 30 * hour) }), product('voltou', 'B000000004', { is_available: false }), product('sem-confirmacao', 'B000000005'), product('inativo', 'B000000006', {}, { isActive: false }), product('unido', 'B000000007', {}, { mergedInto: 'x' }), product('conflito', 'B000000008'), product('sem-data', 'B000000001', { priceCheckedAt: undefined })];
  const db = { collection: () => ({ select: () => ({ get: async () => ({ docs }) }) }) };
  const run = (change, options) => { Object.assign(state, { calls: [], saved: [], looked: [], options: {}, substitutes: {}, replaced: [], failures: 0, conflict: 'conflito', prices: { B000000001: 9.9, B000000002: 10, B000000003: 10, B000000004: 10, B000000006: 5, B000000007: 5, B000000008: 8 } }, change); return syncAmazonPrices(db, { now, pauseMs: 0, lookPauseMs: 0, ...options }); };
  assert.deepEqual(await run({}), { offers: 7, confirmed: 6, changed: 3, saved: 4, skipped: 1, looked: 0, replaced: 0, hidden: 0, blocked: false });
  assert.deepEqual(state.saved.map(row => row[0]).sort(), ['igual-antigo', 'mudou', 'sem-data', 'voltou']);
  assert.deepEqual(state.saved.find(row => row[0] === 'mudou'), ['mudou', 'a', 9.9, 1000, 'amazon-sync', 'amazon-sync']);
  assert.equal(state.calls.length, 1); assert.equal(state.calls[0].length, 6);
  const none = { price: null, none: true };
  let result = await run({ prices: {}, options: { B000000001: { price: 7, none: false }, B000000002: none, B000000004: none, B000000005: { price: null, none: false } } });
  assert.deepEqual([result.hidden, result.changed, state.looked.includes('B000000004')], [1, 2, false]);
  assert.deepEqual(state.saved.map(row => [row[0], row[2]]).sort(), [['igual-recente', null], ['mudou', 7], ['sem-data', 7]]);
  result = await run({ prices: {}, options: { B000000002: none, B000000003: none }, substitutes: { 'igual-recente': { asin: 'B0NOVO0000', price: 11 } } });
  assert.deepEqual([state.replaced, result.replaced, result.hidden], [[['igual-recente', 'a', 'B0NOVO0000']], 1, 1]); assert.deepEqual(state.saved.map(row => row[0]), ['igual-antigo']);
  result = await run({ prices: {}, options: { B000000002: none }, substitutes: { 'igual-recente': { asin: 'B0NOVO0000', price: 11 } } }, { dryRun: true }); assert.deepEqual([result.replaced, state.replaced.length], [1, 0]);
  result = await run({ prices: {}, options: { B000000001: 'HTTP 429', B000000002: none, B000000003: none } }); assert.equal(result.blocked, true); assert.equal(state.looked.length, 1); assert.equal(state.saved.length, 0);
  result = await run({ prices: {}, options: { B000000001: 'layout', B000000002: 'layout', B000000003: none, B000000005: none } }); assert.equal(result.blocked, false); assert.equal(result.hidden, 2);
  await run({ prices: { B000000003: 10.53 } }); assert.deepEqual(state.saved, [['igual-antigo', 'a', 10, 1000, 'amazon-sync', 'amazon-sync']]);
  assert.equal((await run({}, { dryRun: true })).changed, 3); assert.equal(state.saved.length, 0);
  assert.equal((await run({}, { limit: 1 })).offers, 1); assert.equal(state.calls[0].length, 1);
  await run({ failures: 1 }); assert.equal(state.calls.length, 2); assert.equal(state.saved.length, 4);
  await assert.rejects(run({ failures: 2 })); assert.equal(state.saved.length, 0);
  docs.splice(0, docs.length, ...Array.from({ length: 21 }, (_, i) => product(`p${i}`, `B0000001${String(i).padStart(2, '0')}`)));
  await run({}); assert.deepEqual(state.calls.map(call => call.length), [10, 10, 1]);
  delete globalThis.amazonSync;
});

test('A stored Pix price survives while the regular Amazon price is the same', () => {
  assert.equal(keepAmazonPixPrice(180.49, 17147), 171.47); assert.equal(keepAmazonPixPrice(100, 9000), 90);
  for (const [price, stored] of [[180.49, 16000], [100, 8000], [100, 10000], [100, 12000], [100, null]]) assert.equal(keepAmazonPixPrice(price, stored), price);
});

test('Buying options return the lowest new price and only an empty list means unavailable', async () => {
  const source = compile(await readFile('lib/amazon-buying-options.ts', 'utf8')).replace('"cheerio"', JSON.stringify(import.meta.resolve('cheerio'))).replace('"./admin-model"', JSON.stringify(adminUrl)).replace('"./admin-import-fetch"', JSON.stringify(url(`import {AdminError} from ${JSON.stringify(adminUrl)};export const fetchImportResource=async()=>{throw new AdminError("A fonte recusou o acesso (HTTP "+globalThis.amazonStatus+").",502)};`)));
  const { fetchAmazonBuyingOptions, readAmazonBuyingOptions: read } = await import(url(source));
  globalThis.amazonStatus = 404; assert.deepEqual(await fetchAmazonBuyingOptions(ASIN), { price: null, none: true });
  for (const status of [403, 429, 503]) { globalThis.amazonStatus = status; await assert.rejects(fetchAmazonBuyingOptions(ASIN)); }
  delete globalThis.amazonStatus;
  const card = (condition, whole, cents, { asin = ASIN, extra = '' } = {}) => `<div id="aod-offer"><h5 id="aod-offer-heading"> ${condition} </h5><div id="aod-price-1"><style>.x{}</style><span class="aok-offscreen apex-pricetopay-accessibility-label"> R$&nbsp;${whole},${cents} </span><span class="a-price"><span class="a-offscreen"> </span><span class="a-price-whole">${whole}<span>,</span></span><span class="a-price-fraction">${cents}</span></span></div><span data-aod-atc-action='{"asin":"${asin}"}'></span>${extra}</div>`;
  const panel = (total, ...cards) => `<div id="aod-pinned-offer"></div><input id="aod-total-offer-count" value="${total}">${cards.join('')}`;
  assert.deepEqual(read(panel(3, card('Usado - Bom', '9.000', '00'), card('Novo', '14.499', '00'), card('Novo', '14.999', '90')), ASIN), { price: 14499, none: false });
  assert.equal(read(panel(1, card('Novo', '1.299', '90').replace(/<span class="aok-offscreen.*?<\/span>/, '')), ASIN).price, 1299.9);
  assert.deepEqual(read(panel(0), ASIN), { price: null, none: true });
  assert.deepEqual(read(panel(1, card('Usado', '10', '00')), ASIN), { price: null, none: true });
  for (const extra of ['Envio internacional', 'Origem do envio Estados Unidos.', 'Os tributos de importação estão incluídos.']) assert.deepEqual(read(panel(1, card('Novo', '10', '00', { extra })), ASIN), { price: null, none: true });
  assert.equal(read(panel(1, card('Novo', '10', '00', { extra: 'Origem do envio Brasil' })), ASIN).price, 10);
  for (const html of [panel(2), panel(1, card('Novo', '10', '00', { asin: 'B999999999' })), panel(12, card('Usado', '10', '00'))]) assert.deepEqual(read(html, ASIN), { price: null, none: false });
  for (const html of ['', '<title>Robot Check</title><form id="captchacharacters"></form>']) assert.throws(() => read(html, ASIN));
});
