import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const adminUrl = url(compile(await readFile('lib/admin-model.ts', 'utf8'))), identityUrl = url(compile(await readFile('lib/product-identity.ts', 'utf8')));
const load = async (file, replacements) => import(url(Object.entries(replacements).reduce((code, [name, target]) => code.replaceAll(`"${name}"`, JSON.stringify(target)), compile(await readFile(file, 'utf8')))));
const creators = url(compile(await readFile('lib/amazon-creators.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)));
const { sameAmazonProduct, findAmazonSubstitute, replaceAmazonListing } = await load('lib/amazon-substitute.ts', { 'firebase-admin/firestore': url('export const Timestamp={now:()=>({toDate:()=>new Date(0)})};'), './admin-model': adminUrl, './amazon-creators': creators, './product-identity': identityUrl });
const product = (name, brand, specs = {}, category = '') => ({ name, brand, category, specs: Object.entries(specs).map(([name, display]) => ({ name, display })) });
const listing = (title, brand, change = {}) => ({ asin: 'B000000002', title, brand, model: '', partNumber: '', color: '', eans: [], units: 1, ...change });
const same = (a, b) => sameAmazonProduct(a, b).same;
const fridge = product('Geladeira Refrigerador HQ Defrost 230 Litros Preto/Inox HQ-230RDF 127V', 'HQ'), air = product('Ar-Condicionado Janela Eletrônico Wi-Fi AW-10CWBRVGU02 Hisense 127V', 'Hisense', { 'EAN / GTIN': '6926597765778' });

test('The same product is accepted by barcode or by its declared model code', () => {
  assert.ok(same(fridge, listing('Geladeira Refrigerador HQ Defrost 230 Litros Preto HQ-230RDF (127V)', 'HQ', { model: 'HQ-230RDF', color: 'Preto' })));
  assert.ok(same(fridge, listing('Geladeira Refrigerador HQ Defrost 230 Litros Preto HQ-230RDF (127V)', 'HQ')));
  assert.ok(!same(fridge, listing('Geladeira HQ 230 Litros Preto HQ-230RDF 127V', 'HQ', { model: 'HQ-230RDFS' })));
  assert.ok(!same(product('Notebook Positivo N4020C 14', 'Positivo'), listing('Notebook Positivo Motion N4020C', 'Positivo')));
  assert.ok(same(air, listing('Ar-Condicionado Janela 10.000 btus Frio 127V', 'Hisense', { eans: ['6926597765778'], color: 'Branco' })));
  assert.ok(same(product('Caixa JBL Clip 5 Preto', 'JBL', { 'Código do fabricante': 'JBLCLIP5BLK' }), listing('JBL Clip 5 Bluetooth', 'JBL', { partNumber: 'JBLCLIP5BLK', color: 'Preto' })));
});

test('Any difference in voltage, color, size, capacity, edition or model rejects the listing', () => {
  const hq = (title, change) => listing(title, 'HQ', { model: 'HQ-230RDF', color: 'Preto', ...change });
  const refused = [
    [fridge, hq('Geladeira HQ 230 Litros Preto HQ-230RDF (220V)'), 'voltagem'], [fridge, hq('Geladeira HQ 230 Litros Preto HQ-230RDF'), 'voltagem'],
    [fridge, hq('Geladeira HQ 290 Litros Preto HQ-230RDF 127V'), 'medida l'], [fridge, hq('Geladeira HQ 230 Litros Branca HQ-230RDF 127V', { color: 'Branco' }), 'cor'],
    [fridge, hq('Geladeira HQ 230 Litros Preto HQ-230RDFS 127V', { model: 'HQ-230RDFS' }), 'modelo não confirmado'], [fridge, hq('Geladeira HQ 230 Litros HQ-230RDF 127V', { units: 2 }), 'quantidade'],
    [fridge, listing('Geladeira 230 Litros Preto HQ-230RDF 127V', 'Outra', { model: 'HQ-230RDF' }), 'marca'],
    [air, listing('Ar-Condicionado Janela 127V AW-10CWBRVGU02', 'Hisense', { model: 'AW-10CWBRVGU02', eans: ['7891234567895'] }), 'código de barras'],
    [product('Caixa de Som Portátil JBL CLIP5 Preto', 'JBL', { 'Código do fabricante': 'JBLCLIP5' }), listing('JBL Clip 5', 'JBL', { model: 'JBLCLIP5', color: 'Azul' }), 'cor'],
    [product('Smart TV Multi Roku 43" FHD', 'Multi', { Modelo: 'TL052M' }), listing('Smart TV Multi Roku 32" HD', 'Multi', { model: 'TL052M' }), 'medida in'],
    [product('Access Point Ubiquiti U7-PRO Sem Fonte', 'Ubiquiti', { Modelo: 'U7PRO9' }), listing('U7 Pro Com Fonte 30W Ubiquiti', 'Ubiquiti', { model: 'U7PRO9' }), 'fonte'],
    [product('Celular Samsung Galaxy A17 5G 256GB Preto', 'Samsung', { Modelo: 'SM-A176B' }), listing('Samsung Galaxy A17 4G 256GB Preto', 'Samsung', { model: 'SM-A176B' }), 'edição'],
    [product('Celular Samsung Galaxy A17 256GB Preto', 'Samsung', { Modelo: 'SM-A175F' }), listing('Samsung Galaxy A17 Preto', 'Samsung', { model: 'SM-A175F' }), 'capacidade'],
    [product('Notebook Lenovo LOQ i5-13450HX RTX3050', 'Lenovo'), listing('Notebook Lenovo Legion i5-13450HX RTX3050', 'Lenovo', { model: 'RTX3050', partNumber: 'i5-13450HX' }), 'modelo não confirmado'],
    [product('Fone Bluetooth', 'Genérico'), listing('Fone Bluetooth', 'Genérico'), 'marca'],
  ];
  for (const [left, right, reason] of refused) assert.deepEqual(sameAmazonProduct(left, right), { same: false, reason }, right.title);
});

const database = documents => {
  const writes = [], ref = path => ({ path, get: async () => ({ data: () => documents[path] }) });
  return { writes, doc: ref, collection: name => ({ doc: () => ref(`${name}/novo`) }), runTransaction: run => run({ get: target => target.get(), update: (target, data) => writes.push([target.path, data]), set: (target, data) => writes.push([target.path, data]), create: (target, data) => writes.push([target.path, data]) }) };
};
const offer = { id: 'o', storeId: '4', url: 'https://www.amazon.com.br/dp/B000000001', external_id: 'B000000001', price: 1400, priceCents: 140000, is_available: true }, other = { id: 'ml', url: 'https://meli.la/x', priceCents: 120000, is_available: true };
const stored = { name: fridge.name, brandName: 'HQ', specs: [], offers: [offer, other], adminRevision: 3 };
const good = { ...listing('Geladeira HQ 230 Litros Preto HQ-230RDF 127V', 'HQ', { model: 'HQ-230RDF' }), url: 'https://www.amazon.com.br/dp/B000000002?tag=loja-20', price: 1654.44 };

test('The cheapest safe listing is chosen and listings of other products are never taken', async () => {
  const find = (items, extra = {}) => findAmazonSubstitute(database({ 'products/p': stored, ...extra }), 'p', 'o', async () => items);
  assert.equal((await find([{ ...good, asin: 'B000000003', price: 1700 }, good])).asin, 'B000000002');
  assert.equal(await find([good], { 'adminImportSources/amazon-B000000002': { productId: 'outro' } }), null);
  for (const change of [{ price: 300 }, { price: 9000 }, { asin: 'B000000001' }, { title: 'Geladeira HQ-230RDF 220V' }]) assert.equal(await find([{ ...good, ...change }]), null);
  assert.equal(await find([]), null);
});

test('Replacing keeps the offer, records the history and stores how to undo it', async () => {
  const db = database({ 'products/p': stored }), substitute = { ...good, reason: 'modelo idêntico', store: '4' };
  await replaceAmazonListing(db, 'p', 'o', offer.url, substitute);
  const writes = Object.fromEntries(db.writes), [changed, kept] = writes['products/p'].offers;
  assert.deepEqual([changed.id, changed.url, changed.external_id, changed.priceCents, changed.is_available], ['o', good.url, 'B000000002', 165444, true]); assert.deepEqual(kept, other);
  assert.deepEqual([writes['products/p'].bestPriceCents, writes['products/p'].adminRevision], [120000, 4]);
  assert.equal(writes['adminImportSources/amazon-B000000002'].productId, 'p'); assert.equal(writes['priceHistory/novo'].priceCents, 165444);
  assert.deepEqual(writes['adminAudit/novo'].previous, { url: offer.url, externalId: 'B000000001', priceCents: 140000, variantName: null });
  await assert.rejects(replaceAmazonListing(db, 'p', 'o', 'https://mudou', substitute), error => error.status === 409);
});
