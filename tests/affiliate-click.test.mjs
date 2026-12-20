import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const load = async path => {
  const { outputText } = ts.transpileModule(await readFile(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const { offerRedirectHref, clickContext, isAutomatedRequest, metaServerEvent, pixelParameters, AFFILIATE_CLICK_EVENT } = await load('../lib/affiliate-click.ts');
const { siteIntegrations } = await load('../frontend-astro/src/lib/site-integrations.ts');

test('offer buttons point at our redirect with ids only, never the store URL', () => {
  const href = offerRedirectHref('galaxy-s25/x', 'offer 1', 'product_card');
  assert.ok(href.startsWith('/api/oferta?'));
  const params = new URL(href, 'https://comparacel.com.br').searchParams;
  assert.deepEqual(Object.fromEntries(params), { p: 'galaxy-s25/x', o: 'offer 1', pos: 'product_card' });
});

test('click context keeps only valid event ids, positions, page types and campaign tags', () => {
  const id = '3b241101-e2bb-4255-8caf-4136c566a962';
  const context = clickContext(new URLSearchParams({ eid: id, pos: 'product_hero', pt: 'search', utm_source: 'facebook', utm_campaign: 'black friday 2026', utm_content: '<script>', url: 'https://evil.test' }));
  assert.deepEqual(context, { eventId: id, position: 'product_hero', pageType: 'search', utm: { utm_source: 'facebook', utm_campaign: 'black friday 2026' } });
  const forged = clickContext(new URLSearchParams({ eid: 'not-a-uuid', pos: 'x/../y', pt: 'arbitrary' }));
  assert.deepEqual(forged, { eventId: null, position: null, pageType: null, utm: {} });
});

test('crawlers, link previews and prefetches are not counted as clicks', () => {
  const browser = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
  assert.equal(isAutomatedRequest(new Headers({ 'user-agent': browser })), false);
  assert.equal(isAutomatedRequest(new Headers({ 'user-agent': browser, 'sec-purpose': 'prefetch;prerender' })), true);
  for (const agent of ['', 'facebookexternalhit/1.1', 'Googlebot/2.1', 'curl/8.0', 'WhatsApp/2.23.20.0 A'])
    assert.equal(isAutomatedRequest(new Headers(agent ? { 'user-agent': agent } : {})), true, agent);
});

test('browser and server events share name and id so Meta deduplicates them', () => {
  const record = { eventId: '3b241101-e2bb-4255-8caf-4136c566a962', productId: 'phone', productName: 'Phone X', offerId: 'o1', merchant: 'Amazon', position: 'product_card', pageType: 'category', utm: {}, browserEvent: true, metaClick: true };
  const event = metaServerEvent(record, { ip: '203.0.113.9', userAgent: 'UA', fbp: 'fb.1.1.2', fbc: null, sourceUrl: 'https://comparacel.com.br/produto/phone' }, 1_700_000_000_123);
  assert.equal(event.event_name, AFFILIATE_CLICK_EVENT);
  assert.equal(event.event_name, 'AffiliateClick');
  assert.equal(event.event_id, record.eventId);
  assert.equal(event.event_time, 1_700_000_000);
  assert.equal(event.action_source, 'website');
  assert.deepEqual(event.user_data, { client_ip_address: '203.0.113.9', client_user_agent: 'UA', fbp: 'fb.1.1.2' });
  assert.deepEqual(event.custom_data, pixelParameters(record));
  assert.deepEqual(event.custom_data, { content_type: 'product', content_ids: ['phone'], product_id: 'phone', content_name: 'Phone X', product_name: 'Phone X', store: 'Amazon', offer_id: 'o1', button_position: 'product_card', page_type: 'category' });
  assert.equal(JSON.stringify(event).includes('Purchase'), false);
});

test('the Pixel base code comes only from GTM, so the site never initializes it a second time', async () => {
  const integrations = siteIntegrations({ PREVIEW_MODE: 'false', META_PIXEL_ID: '1234567890123456' });
  assert.equal(Object.hasOwn(integrations, 'metaPixelId'), false);
  const component = await readFile(new URL('../frontend-astro/src/components/SiteIntegrations.astro', import.meta.url), 'utf8');
  assert.equal(/fbevents|fbq\(/.test(component), false);
});

test('AffiliateClick is sent once per click from real offer data, keeping the GTM affiliate_click event', async () => {
  const analytics = await readFile(new URL('../frontend-astro/src/lib/analytics.ts', import.meta.url), 'utf8');
  assert.equal(analytics.match(/trackCustom/g).length, 1);
  assert.match(analytics, /conversionPayload\('affiliate_click'/);
  assert.match(analytics, /store: payload\.merchant/);
  assert.equal(/['"](Amazon|Shopee|Mercado Livre)['"]/.test(analytics), false);
  const params = pixelParameters({ productId: '123', productName: 'Acer Aspire 5', merchant: 'Amazon' });
  assert.equal(params.store, 'Amazon');
  assert.equal(params.product_name, 'Acer Aspire 5');
  assert.equal(params.product_id, '123');
});
