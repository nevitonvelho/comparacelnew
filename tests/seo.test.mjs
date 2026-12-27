import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const model = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL('../lib/product-model.ts', import.meta.url), 'utf8'))).toString('base64')}`;
const identity = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL('../lib/product-identity.ts', import.meta.url), 'utf8'))).toString('base64')}`;
const offerModule = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL('../lib/product-offers.ts', import.meta.url), 'utf8'))).toString('base64')}`;
const source = compile(await readFile(new URL('../lib/seo.ts', import.meta.url), 'utf8')).replace('"./product-model"', JSON.stringify(model)).replace('"./product-identity"', JSON.stringify(identity)).replace('"./product-offers"', JSON.stringify(offerModule));
const { productSchema, serializeJsonLd, pageMetadata, absoluteUrl, productModifiedAt, productSearchTitle, conciseTitle, uniqueProductSearchTitle, authoredTitle, authoredProductTitle, comparisonMetadata, productDescription } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const product = { id: 'teste', name: 'Produto teste', brand: 'Marca', category: 'celulares', imageUrl: null, offers: [] };
test('structured offers only use available offers with known positive prices and never fake ratings', () => {
  assert.equal(productSchema(product).offers, undefined);
  const result = productSchema({ ...product, offers: [
    { available: true, price: 100, url: 'https://www.amazon.com.br/um', store: 'Uma' },
    { available: true, price: 200, url: 'https://www.amazon.com.br/dois', store: 'Duas' },
    { available: false, price: 1, url: 'https://www.amazon.com.br/tres' },
    { available: true, price: null, url: 'https://www.amazon.com.br/quatro' },
  ] });
  assert.equal(result.offers.offerCount, 2);
  assert.equal(result.offers.lowPrice, 100);
  assert.equal(result.offers.highPrice, 200);
  assert.equal(result.aggregateRating, undefined);
  assert.equal(result.offers.offers[0].availability, undefined);
});
test('JSON-LD cannot terminate its script and metadata shares one absolute canonical URL', () => {
  const value = { name: '</script><script>alert(1)</script>' };
  const serialized = serializeJsonLd(value);
  assert(!serialized.includes('<'));
  assert.deepEqual(JSON.parse(serialized), value);
  const metadata = pageMetadata('Título', 'Descrição', '/produto/teste');
  assert.equal(metadata.alternates.canonical, absoluteUrl('/produto/teste'));
  assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
  assert.equal(metadata.twitter.card, 'summary_large_image');
});

test('product schema uses only unambiguous GTINs with valid check digits from explicit specifications', () => {
  const schema = values => productSchema({ ...product, specs: values.map(display => ({ name: 'EAN / GTIN', slug: 'ean', display })) });
  assert.equal(schema(['4006381333931']).gtin13, '4006381333931');
  assert.equal(schema(['96385074']).gtin8, '96385074');
  assert.equal(schema(['036000291452']).gtin12, '036000291452');
  assert.equal(schema(['10012345678902']).gtin14, '10012345678902');
  assert.equal(schema(['4006 3813 33931']).gtin13, '4006381333931');
  for (const value of ['4006381333932', '0000000000000', 'EAN 4006381333931', '4006381333931 / 96385074']) {
    assert(!Object.keys(schema([value])).some(key => key.startsWith('gtin')));
  }
  assert(!Object.keys(schema(['4006381333931', '96385074'])).some(key => key.startsWith('gtin')));
  assert.equal(productSchema({ ...product, specs: [{ name: 'Modelo', display: '4006381333931' }] }).gtin13, undefined);
});

test('family pages do not identify multiple variants as one GTIN or aggregate offer', () => {
  const result = productSchema({ ...product, familyGrouped: true, specs: [{ name: 'EAN', display: '4006381333931' }], offers: [{ available: true, price: 100, url: 'https://www.amazon.com.br/item', store: 'Loja' }] });
  assert.equal(result.gtin13, undefined);
  assert.equal(result.offers, undefined);
});

test('structured offers reject nonfinite prices and nonweb destinations', () => {
  const result = productSchema({ ...product, offers: [
    { available: true, price: Infinity, url: 'https://www.amazon.com.br/item' },
    { available: true, price: 100, url: 'javascript:alert(1)' },
  ] });
  assert.equal(result.offers, undefined);
});

test('sitemap update date uses actual product and price dates, ignoring invalid or future timestamps',()=>{
  const now=Date.parse('2026-10-04T12:00:00Z');
  assert.equal(productModifiedAt({...product,updatedAt:'2026-10-01',offers:[{priceUpdatedAt:'2026-10-03'},{priceUpdatedAt:'2099-01-01'},{priceUpdatedAt:'bad'}]},now),'2026-10-03T00:00:00.000Z');
  assert.equal(productModifiedAt(product,now),undefined);
});

test('product titles preserve storage, voltage and manufacturer model within the title budget',()=>{
 const a=productSearchTitle({...product,name:'A17 Pro Max Celular 4G 128GB 12GB RAM 5160mAh Prata'});
 const b=productSearchTitle({...product,name:'A17 Pro Max Celular 4G 64GB 12GB RAM 5160mAh Laranja'});
 assert.notEqual(a,b);assert(a.includes('128GB'));assert(b.includes('64GB'));
 for(const voltage of ['127V','220V']){
  const title=productSearchTitle({...product,name:'Cafeteira Elétrica Electrolux Inox Filtro Permanente Removível Capacidade 1,5L 38 Xícaras ECM30 '+voltage});
  assert(title.includes('ECM30'));assert(title.includes(voltage));assert(title.length+13<=65);
 }
 assert(conciseTitle('Um guia muito longo com muitas informações para pesquisar e comparar as melhores opções de compra').length<=53);
});
test('short product URLs preserve identity, are stable and distinguish similar imported names',async()=>{
 const {publicProductSlug}=await import(model);
 const prefix='cafeteira-eletrica-electrolux-inox-filtro-permanente-removivel-capacidade-15l-38-xicaras-funcao-timer-';
 const a=publicProductSlug(prefix+'ecm30-127v');const b=publicProductSlug(prefix+'ecm30-220v');
 assert.notEqual(a,b);assert.equal(publicProductSlug(a),a);assert.equal(publicProductSlug('jbl-wave-beam-2'),'jbl-wave-beam-2');
 assert(absoluteUrl('/produto/'+a).length<=120);assert(/^[a-z0-9-]+$/.test(a));
});

test('similarly named products retain unique titles without inventing missing attributes',()=>{
 const a={...product,id:'cadeira-gamer-speed-preta',name:'Cadeira Gamer XT Racer Speed Series, Reclinável, Descanso de Braço 2D e Apoio de Pés'};
 const b={...a,id:'cadeira-gamer-speed-cinza',name:'Cadeira Gamer XT Racer Speed Series, Reclinável, Descanso de Braço 2D'};
 assert.notEqual(uniqueProductSearchTitle(a,[a,b]),uniqueProductSearchTitle(b,[a,b]));
 const identical=[{...a,id:'modelo-a'},{...a,id:'modelo-b'}];
 assert.notEqual(uniqueProductSearchTitle(identical[0],identical),uniqueProductSearchTitle(identical[1],identical));
});

test('title budgets include the complete site suffix',()=>{
 const title=productSearchTitle({...product,name:'Cafeteira Elétrica Electrolux Inox Filtro Permanente ECM30 220V'});
 assert(pageMetadata(title,'Descrição','/produto/teste').openGraph.title.length<=65);
});


test('comparison metadata retains both model identities even for long imported names',()=>{
 const a={...product,name:'Samsung Galaxy A56 5G 256GB Smartphone com Tela AMOLED Preto'},b={...product,name:'Motorola Edge 60 Fusion 256GB Smartphone com Câmera e Carregamento Verde'};
 const meta=comparisonMetadata(a,b,'/comparar/a-vs-b','Diferenças cadastradas');
 assert(meta.title.includes('Galaxy A56'));assert(meta.title.includes('Motorola'));assert(meta.title.includes(' vs '));assert(meta.openGraph.title.includes(meta.title));
});
test('unavailable products retain an honest description and no invented offers',()=>{
 const p={...product,metaDescription:'Preço antigo promocional'};
 assert(productDescription(p).includes('Sem ofertas disponíveis'));
 assert.equal(productSchema(p).offers,undefined);
});

test('a title written in the panel is used whole and never repeated',()=>{
 const a={...product,id:'a',searchTitle:'Moto G23 128 GB: preço, câmera e bateria em detalhes'},b={...product,id:'b'};
 assert.equal(authoredProductTitle(a,[a,b]),'Moto G23 128 GB: preço, câmera e bateria em detalhes | Comparacel');
 assert.equal(authoredProductTitle(b,[a,b]),null);
 assert.equal(authoredProductTitle(a,[a,{...b,searchTitle:a.searchTitle.toUpperCase()}]),null);
 assert.equal(authoredTitle('Moto G23 | Comparacel'),'Moto G23 | Comparacel');
 const long='x'.repeat(70);assert.equal(authoredTitle(long),long);
});
