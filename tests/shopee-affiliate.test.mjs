import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const admin = url(compile(await readFile('lib/admin-model.ts', 'utf8')));
const apiUrl = url(compile(await readFile('lib/shopee-affiliate.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(admin)));
const { shopeeItem, readShopeePrice, resolveShopeePrice, mixesCapacities, fetchShopeePrices, fetchShopeeAffiliateLink } = await import(apiUrl);
const { AdminError } = await import(admin);
const saves = globalThis.shopeeSaves = [];
globalThis.shopeeSave = async (...args) => { if (args[2] === 'conflict') throw new AdminError('mudou', 409); saves.push(args); };
const { syncShopeePrices } = await import(url(compile(await readFile('lib/shopee-price-sync.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(admin)).replace('"./shopee-affiliate"', JSON.stringify(apiUrl))
  .replace('"./admin-price-update"', JSON.stringify(url('export const saveRefreshedPrice=(...args)=>globalThis.shopeeSave(...args);')))));
process.env.SHOPEE_AFFILIATE_APP_ID = '123'; process.env.SHOPEE_AFFILIATE_SECRET = 'segredo';

const item = { shopId: '10', itemId: '20' };
const node = (min, max = min, ids = item) => ({ itemId: Number(ids.itemId), shopId: Number(ids.shopId), priceMin: String(min), priceMax: String(max) });

test('identifies the listing and never uses another one', () => {
  assert.deepEqual(shopeeItem('SHP10-20'), item);
  for (const value of ['B012345678', 'SHP10', 'SHP10-20){x', null]) assert.equal(shopeeItem(value), null);
  assert.equal(readShopeePrice({ nodes: [node(99.9)] }, item).price, 99.9);
  assert.equal(readShopeePrice({ nodes: [node(99.9, 99.9, { shopId: '10', itemId: '21' })] }, item).price, null);
  assert.deepEqual(readShopeePrice({ nodes: [node(99, 120)] }, item), { price: 99, reason: '', max: 120, mixed: false });
  assert.equal(readShopeePrice({ nodes: [node(120, 99)] }, item).price, null);
  assert.equal(readShopeePrice({ nodes: [] }, item).price, null);
  assert.equal(readShopeePrice({ nodes: [node(0)] }, item).price, null);
});

test('keeps a stored Pix price that is still the exact discount', () => {
  const single = (price, stored) => resolveShopeePrice({ price, reason: '' }, stored);
  assert.deepEqual(single(1509.79, 138901), { price: 1389.01, condition: 'pix', from: false });
  assert.deepEqual(single(100, 9500), { price: 95, condition: 'pix', from: false });
  assert.deepEqual(single(3798.98, 332031), { price: 3320.31, condition: 'pix', from: false });
  assert.deepEqual(single(100, 9300), { price: 100, condition: 'standard', from: false });
  assert.deepEqual(single(100, null), { price: 100, condition: 'standard', from: false });
});

test('follows the lowest price of a listing with several and never swaps capacities', () => {
  const fridge = { price: 3299, max: 3526, mixed: false, reason: '' };
  assert.deepEqual(resolveShopeePrice(fridge, 294308), { price: 3299, condition: 'standard', from: true });
  assert.deepEqual(resolveShopeePrice(fridge, 303508), { price: 3035.08, condition: 'pix', from: true });
  // Someone checked the dearer variation: it is an exact price.
  assert.deepEqual(resolveShopeePrice(fridge, 352600), { price: 3526, condition: 'standard', from: false });
  assert.deepEqual(resolveShopeePrice(fridge, 324392), { price: 3243.92, condition: 'pix', from: false });
  const phone = { price: 5999, max: 8400, mixed: true, reason: '' };
  assert.equal(resolveShopeePrice(phone, 700000), null);
  assert.deepEqual(resolveShopeePrice(phone, 551908), { price: 5519.08, condition: 'pix', from: true });
  for (const title of ['IPhone 16 Plus 128gb/256gb Original', 'Xbox One S 500GB | 1TB', 'iPhone 17 256GB • 512GB • 1TB', 'iPhone 16 128 / 256gb']) assert.equal(mixesCapacities(title), true, title);
  for (const title of ['Geladeira Consul 455 Litros 110V/220V', 'Galaxy A56 8GB 256GB', 'Moto G 256GB 12GB RAM', null]) assert.equal(mixesCapacities(title), false, String(title));
});

test('signs the exact body and treats a GraphQL refusal as an error, not as a missing listing', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (address, init) => {
      const [, stamp, signature] = init.headers.Authorization.match(/^SHA256 Credential=123, Timestamp=(\d+), Signature=([a-f0-9]{64})$/);
      assert.equal(signature, createHash('sha256').update(`123${stamp}${init.body}segredo`).digest('hex'));
      assert.equal(address, 'https://open-api.affiliate.shopee.com.br/graphql');
      return Response.json({ data: { o0: { nodes: [node(50)] } } });
    };
    assert.equal((await fetchShopeePrices([item]))[0].price, 50);
    globalThis.fetch = async () => Response.json({ errors: [{ message: 'segredo', extensions: { code: 10030 } }] });
    await assert.rejects(fetchShopeePrices([item]), error => error.status === 502 && /10030/.test(error.message) && !/segredo/.test(error.message));
  } finally { globalThis.fetch = original; }
});

test('returns only the affiliate link of the same listing', async () => {
  const original = globalThis.fetch;
  const answer = nodes => { globalThis.fetch = async () => Response.json({ data: { o0: { nodes } } }); return fetchShopeeAffiliateLink(item); };
  try {
    assert.equal(await answer([{ itemId: 20, shopId: 10, offerLink: 'https://s.shopee.com.br/Abc123' }]), 'https://s.shopee.com.br/Abc123');
    assert.equal(await answer([{ itemId: 21, shopId: 10, offerLink: 'https://s.shopee.com.br/Abc123' }]), null);
    for (const offerLink of ['https://shopee.com.br/product/10/20', 'http://s.shopee.com.br/x', 'https://s.shopee.com.br.evil.test/x', 'https://s.shopee.com.br/', undefined]) assert.equal(await answer([{ itemId: 20, shopId: 10, offerLink }]), null);
    assert.equal(await answer([]), null);
    await assert.rejects(fetchShopeeAffiliateLink({ shopId: '10', itemId: '20){x' }), error => error.status === 422);
  } finally { globalThis.fetch = original; }
});

test('saves confirmed prices marks ranges and keeps missing listings and implausible jumps', async () => {
  const now = Date.now(), prices = { 1: [100], 2: [100], 3: [10, 20], 10: [10, 20], 13: [50], 4: null, 5: [30], 6: [100], 7: [110] };
  const offer = (n, cents, age = 1e9) => ({ id: `o${n}`, url: 'https://s.shopee.com.br/x', external_id: `SHP10-${n}`, priceCents: cents, is_available: true, priceCheckedAt: { toMillis: () => now - age } });
  const docs = [['pix', offer(1, 9200)], ['recent', offer(2, 10000, 1000)], ['range', offer(3, 1500)], ['marked', { ...offer(10, 1000, 1000), priceFrom: true }], ['missing', offer(4, 1500, 6 * 864e5)], ['jump', offer(5, 10000)], ['conflict', offer(6, 9000)], ['changed', offer(7, 10000)], ['gone', offer(11, 1500, 8 * 864e5)], ['off', { ...offer(12, 1500), is_available: false }], ['back', { ...offer(13, 5000, 1000), is_available: false, unavailableBy: 'shopee-sync' }], ['draft', offer(8, 1), false], ['amazon', { ...offer(9, 1), external_id: 'B012345678' }]]
    .map(([id, entry, isActive = true]) => ({ id, data: () => ({ isActive, offers: [entry] }) }));
  const db = { collection: () => ({ select: () => ({ get: async () => ({ docs }) }) }) };
  const original = globalThis.fetch;
  globalThis.fetch = async (_, init) => Response.json({ data: Object.fromEntries([...JSON.parse(init.body).query.matchAll(/o(\d+):productOfferV2\(itemId:(\d+)/g)].map(([, index, id]) => [`o${index}`, { nodes: prices[id] ? [node(...prices[id], ...(prices[id].length === 1 ? [prices[id][0]] : []), { shopId: '10', itemId: id })] : [] }])) });
  try {
    const dry = await syncShopeePrices(db, { dryRun: true, now, pauseMs: 0 });
    assert.equal(saves.length, 0); assert.equal(dry.offers, 10); assert.equal(dry.hidden, 1);
    assert.deepEqual(await syncShopeePrices(db, { now, pauseMs: 0 }), { offers: 10, confirmed: 7, changed: 3, saved: 4, skipped: 1, unconfirmed: 2, suspicious: 1, hidden: 1 });
  } finally { globalThis.fetch = original; }
  assert.deepEqual(saves.map(args => [args[2], args[5], args[7], args[8], args[9]]).sort(), [['back', 50, 'standard', 'shopee-sync', false], ['changed', 110, 'standard', 'shopee-sync', false], ['gone', null, 'standard', 'shopee-sync', undefined], ['pix', 92, 'pix', 'shopee-sync', false], ['range', 10, 'standard', 'shopee-sync', true]]);
});

test('hides nothing when many listings disappear at once', async () => {
  const now = Date.now(), before = saves.length, hidden = [];
  const docs = Array.from({ length: 8 }, (_, n) => ({ id: `p${n}`, data: () => ({ isActive: true, offers: [{ id: 'o', url: 'https://s.shopee.com.br/x', external_id: `SHP10-${n + 1}`, priceCents: 100, is_available: true, priceCheckedAt: { toMillis: () => now - 9 * 864e5 } }] }) }));
  const run = async count => syncShopeePrices({ collection: () => ({ select: () => ({ get: async () => ({ docs: docs.slice(0, count) }) }) }) }, { now, pauseMs: 0, dryRun: true, onHide: target => hidden.push(target.productId) });
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ data: {} });
  try { assert.equal((await run(8)).hidden, 0); assert.deepEqual(hidden, []); assert.equal((await run(3)).hidden, 3); } finally { globalThis.fetch = original; }
  assert.equal(saves.length, before);
});
