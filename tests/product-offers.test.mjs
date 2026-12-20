import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const source = await readFile(new URL('../lib/product-offers.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { purchaseOffers, lowestOfferPrice, offerCta, hasActiveOffer, isPartnerOfferUrl } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const offer = (id, price, available = true, url = `https://amzn.to/${id}?tag=partner`) => ({ id, price, available, url, store: 'Amazon' });
test('public eligibility requires an available link with a confirmed positive price', () => {
  assert.equal(hasActiveOffer({ offers: [] }), false);
  for (const candidate of [offer('inactive', 100, false), offer('missing', 100, true, null), offer('empty', 100, true, ''), offer('spaces', 100, true, '   '), offer('unknown', null), offer('zero', 0), offer('negative', -1), offer('invalid', NaN)]) {
    assert.equal(hasActiveOffer({ offers: [candidate] }), false);
    assert.deepEqual(purchaseOffers({ offers: [candidate] }), []);
  }
  assert.equal(hasActiveOffer({ offers: [offer('inactive', 100, false), offer('active', null)] }), false);
  assert.equal(hasActiveOffer({offers:[offer('priced', 100)]}), true);
});
test('purchase offers preserve affiliate URLs, exclude unavailable links and do not mutate catalog order', () => {
  const offers = [offer('unknown', null), offer('high', 300), offer('sold-out', 10, false), offer('no-link', 5, true, null), offer('low', 100)];
  const sorted = purchaseOffers({ offers });
  assert.deepEqual(sorted.map(item => item.id), ['low', 'high']);
  assert.equal(sorted[0].url, 'https://amzn.to/low?tag=partner');
  assert.equal(offers[0].id, 'unknown');
  assert.equal(lowestOfferPrice(sorted), 100);
});
test('unknown prices do not become zero and tied offers keep their identity', () => {
  assert.equal(lowestOfferPrice([]), null);
  assert.equal(lowestOfferPrice([offer('unknown', null)]), null);
  assert.equal(lowestOfferPrice([offer('free', 0)]), 0);
  assert.deepEqual(purchaseOffers({ offers: [offer('a', 50), offer('b', 50)] }).map(item => item.id), ['a', 'b']);
});
test('CTAs identify the merchant without inferring a promotion', () => {
  assert.equal(offerCta('Shopee'), 'Ver oferta na Shopee');
  assert.equal(offerCta('Mercado Livre'), 'Ver oferta no Mercado Livre');
  assert.equal(offerCta('Amazon.com.br'), 'Conferir preço na Amazon');
  assert.equal(offerCta('Loja local'), 'Ver oferta em Loja local');
});


test('model identity under review cannot leak back into public cards or purchase links',()=>{
 const product={identityReviewRequired:true,offers:[offer('active',100)]};
 assert.equal(hasActiveOffer(product),false);assert.deepEqual(purchaseOffers(product),[]);
});

// Accessory guard: a mismatched accessory never becomes the headline price.
const priced = (id, price, extra = {}) => ({ id, store: 'Loja ' + id, url: 'https://www.amazon.com.br/dp/' + id, price, available: true, ...extra });
test('an accessory matched to the wrong sheet is not the headline price', () => {
  const offers = purchaseOffers({ offers: [priced('filtro', 57.19), priced('a', 5999), priced('b', 5999)] });
  assert.deepEqual(offers.map(o => o.id), ['a', 'b']);
  assert.equal(lowestOfferPrice(offers), 5999);
});
test('cheaper versions grouped in the same sheet stay visible', () => {
  for (const prices of [[2498.99, 4499.99, 9399.99], [263.05, 346, 349.9, 1199.9, 1333.22], [77.9, 234.9, 249.9], [79.99, 339.99]]) {
    const offers = purchaseOffers({ offers: prices.map((p, i) => priced('o' + i, p)) });
    assert.equal(offers.length, prices.length); assert.equal(offers[0].price, prices[0]);
  }
});
test('a single offer is kept and several mismatched accessories are all dropped', () => {
  assert.equal(purchaseOffers({ offers: [priced('a', 12)] }).length, 1);
  assert.deepEqual(purchaseOffers({ offers: [priced('p1', 9), priced('p2', 20), priced('a', 2000), priced('b', 2100)] }).map(o => o.id), ['a', 'b']);
});
test('the accessory guard keeps excluding unavailable, unpriced and review-pending offers', () => {
  assert.deepEqual(purchaseOffers({ offers: [priced('c', 30), priced('x', 10, { available: false }), priced('y', null), priced('a', 20)] }).map(o => o.id), ['a', 'c']);
  assert.deepEqual(purchaseOffers({ identityReviewRequired: true, offers: [priced('a', 20)] }), []);
});

test('only Amazon, Mercado Livre and Shopee links are offered', () => {
  for (const url of ['https://www.amazon.com.br/dp/B1?tag=x', 'https://amzn.to/a', 'https://meli.la/a', 'https://produto.mercadolivre.com.br/MLB-1', 'https://s.shopee.com.br/a']) assert.equal(isPartnerOfferUrl(url), true, url);
  for (const url of ['https://www.awin1.com/pclick.php?p=1', 'https://www.kabum.com.br/produto/1', 'https://www.magazinevoce.com.br/x', 'https://amazon.com.br.evil.test/', 'https://notamazon.com.br/', null]) assert.equal(isPartnerOfferUrl(url), false, String(url));
  const offers = [offer('awin', 10, true, 'https://www.awin1.com/pclick.php?p=1'), offer('amazon', 100)];
  assert.deepEqual(purchaseOffers({ offers }).map(item => item.id), ['amazon']);
  assert.equal(hasActiveOffer({ offers: [offers[0]] }), false);
});
