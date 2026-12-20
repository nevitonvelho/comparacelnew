import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const dataUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const adminUrl = dataUrl(compile(await readFile('lib/admin-model.ts', 'utf8')));
const keywordsUrl = dataUrl(compile(await readFile('lib/blog-keywords.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)));
const modelUrl = dataUrl(compile(await readFile('lib/blog-model.ts', 'utf8')).replace('"./admin-model"', JSON.stringify(adminUrl)));
const { validateBlogPost, isPublicBlogPost, validateBlogSlug } = await import(modelUrl);
const valid = { slug: 'guia-de-compra', title: 'Como comparar antes de comprar', description: 'Entenda os critérios de compra.', introduction: 'Compare de acordo com suas necessidades.', category: 'Guias', author: 'Equipe ComparaCel', authorBio: 'Equipe responsável pela revisão editorial.', sections: [{ heading: 'Necessidades', body: 'Avalie o uso pretendido.' }, { heading: 'Ficha técnica', body: 'Confira as informações disponíveis.' }], productIds: ['celular-a'], sources: [{ label: 'Fonte', url: 'https://example.org/ficha' }], coverUrl: '', coverAlt: '', status: 'draft', reviewed: false, publishAt: '' };
test('drafts and future schedules never qualify for public responses', () => {
  const now = Date.now(), past = new Date(now - 1000).toISOString(), future = new Date(now + 60000).toISOString();
  for (const post of [{ ...valid, publishAt: past }, { ...valid, status: 'published', publishAt: past }, { ...valid, status: 'scheduled', reviewed: true, publishAt: future }, { ...valid, status: 'published', reviewed: true, publishAt: 'invalid' }, { ...valid, status: 'draft', reviewed: true, publishAt: past }]) assert.equal(isPublicBlogPost(post, now), false);
  assert.equal(isPublicBlogPost({ ...valid, status: 'scheduled', reviewed: true, publishAt: past }, now), true);
  assert.equal(isPublicBlogPost({ ...valid, status: 'published', reviewed: true, publishAt: past }, now), true);
});
test('publishing requires review, authorship and meaningful sections', () => {
  assert.equal(validateBlogPost(valid).status, 'draft');
  const ready = { ...valid, status: 'published', reviewed: true };
  assert.equal(validateBlogPost(ready).status, 'published');
  for (const change of [{ reviewed: false }, { author: '' }, { introduction: '' }, { description: '' }, { sections: [valid.sections[0]] }]) assert.throws(() => validateBlogPost({ ...ready, ...change }));
  assert.throws(() => validateBlogPost({ ...ready, publishAt: new Date(Date.now() + 60000).toISOString() }));
});
test('drafts can be saved while sections and source citations are still being written', () => {
  const workInProgress = { ...valid, sections: [{ heading: 'Critério em construção', body: '' }], sources: [{ label: '', url: '' }] };
  const saved = validateBlogPost(workInProgress);
  assert.equal(saved.sections[0].heading, 'Critério em construção');
  assert.deepEqual(saved.sources, [{ label: '', url: '' }]);
  assert.throws(() => validateBlogPost({ ...workInProgress, status: 'published', reviewed: true }));
});
test('unsafe URLs, document paths, excessive products and reserved slugs are rejected', () => {
  for (const slug of ['../private', 'sobre', '_next', 'bad/path', '']) assert.throws(() => validateBlogSlug(slug));
  for (const url of ['javascript:alert(1)', 'http://example.org', 'https://user:secret@example.org']) assert.throws(() => validateBlogPost({ ...valid, sources: [{ label: 'Fonte', url }] }));
  assert.throws(() => validateBlogPost({ ...valid, productIds: Array.from({ length: 9 }, (_, i) => `modelo-${i}`) }));
  assert.throws(() => validateBlogPost({ ...valid, coverUrl: 'https://example.org/image.png', coverAlt: '' }));
  assert.throws(() => validateBlogPost({ ...valid, status: 'scheduled', reviewed: true, publishAt: new Date(Date.now() - 1000).toISOString() }));
});

const memoryDbUrl = dataUrl(`export function getAdminDatabase() { return globalThis.blogTestDatabase; }`);
const timestampUrl = dataUrl(`export const Timestamp = { fromDate: d => d.toISOString() };`);
const storeUrl = dataUrl(compile(await readFile('lib/blog-store.ts', 'utf8')).replace('import "server-only";', '').replace('"./firebase/admin"', JSON.stringify(memoryDbUrl)).replace('"./admin-model"', JSON.stringify(adminUrl)).replace('"./blog-model"', JSON.stringify(modelUrl)).replace('"firebase-admin/firestore"', JSON.stringify(timestampUrl)));
const { saveBlogPost, readBlogPost, listBlogPosts } = await import(storeUrl);
test('publication persists transactionally; stale editors cannot overwrite or collide with an existing URL', async () => {
  const documents = new Map(), audit = [];
  const doc = path => ({ path, id: path.split('/').at(-1), get: async () => ({ data: () => documents.get(path) }) });
  globalThis.blogTestDatabase = {
    doc,
    collection: name => ({ doc: () => ({ path: `${name}/audit-${audit.length}` }), where() { return this; }, get: async () => ({ docs: [...documents.entries()].filter(([path]) => path.startsWith(`${name}/`)).map(([path, value]) => ({ id: path.split('/').at(-1), data: () => value })) }) }),
    runTransaction: async callback => callback({ get: async ref => ({ data: () => documents.get(ref.path) }), set: (ref, value) => ref.path.startsWith('adminAudit/') ? audit.push(value) : documents.set(ref.path, value) }),
  };
  const actor = { uid: 'editor', email: 'editor@example.org' };
  const draft = await saveBlogPost({ ...valid, revision: 0 }, actor);
  assert.equal(draft.revision, 1);
  assert.equal(await readBlogPost(valid.slug), null);
  assert.equal((await listBlogPosts()).length, 0);
  await assert.rejects(saveBlogPost({ ...valid, revision: 0 }, actor), error => error.status === 409);
  const published = await saveBlogPost({ ...draft, status: 'published', reviewed: true }, actor);
  assert.equal(published.revision, 2); assert(published.publishAt);
  assert.equal((await readBlogPost(valid.slug)).title, valid.title);
  assert.equal((await listBlogPosts()).length, 1);
  await assert.rejects(saveBlogPost({ ...draft, title: 'Stale write' }, actor), error => error.status === 409);
  await saveBlogPost({ ...published, status: 'draft', reviewed: false }, actor);
  assert.equal(await readBlogPost(valid.slug), null);
  assert.equal((await listBlogPosts()).length, 0);
  assert.equal(audit.length, 3); assert.equal(audit[0].actorEmail, actor.email);
});

const adminApiUrl = dataUrl(`
export const adminHeaders = { 'Cache-Control': 'no-store, private' };
export async function requireAdministrator(request, permission) { globalThis.blogRouteCalls.push(['auth', permission]); if (!globalThis.blogRouteAllowed) throw Object.assign(new Error('Forbidden'), { status: 403 }); return { uid: 'editor' }; }
export async function readAdminJson(request) { return request.json(); }
export function adminFailure(error) { return Response.json({ error: error.message }, { status: error.status || 503 }); }
`);
const storeRouteUrl = dataUrl(`export async function listBlogPosts() { globalThis.blogRouteCalls.push(['list']); return []; } export async function saveBlogPost(input) { globalThis.blogRouteCalls.push(['save']); return input; } export async function readBlogPost() { return null; }`);
const revalidateUrl = dataUrl(`export function revalidatePath(path) { globalThis.blogRouteCalls.push(['invalidate', path]); }`);
const catalogUrl = dataUrl(`export async function getServerProducts() { globalThis.blogRouteCalls.push(['products']); return []; }`);
const blogProductsUrl = dataUrl(`export async function blogProductCategories() { return [{id:"videogames",name:"Videogames"}]; } export async function browseBlogProducts(category,query) { globalThis.blogBrowseArgs=[category,query]; return []; } export async function readBlogProducts() { globalThis.blogRouteCalls.push(['products']); return []; } export async function findBlogProducts() { globalThis.blogRouteCalls.push(['search']); return { products: globalThis.blogSearchProducts || [] }; } export function blogProductPreview(product) { return product; }`);
const rateDbUrl = dataUrl(`export function getAdminDatabase() { return { collection: () => ({ doc: () => ({}) }), runTransaction: async callback => callback({ get: async () => ({ data: () => globalThis.blogRateState }), set: (_, value) => { globalThis.blogRateState = value; globalThis.blogRouteCalls.push(['limit']); } }) }; }`);
async function loadBlogRoute(file) {
  let source = compile(await readFile(file, 'utf8'));
  for (const [name, value] of Object.entries({ '@/lib/http': import.meta.resolve('./helpers/http.mjs'), '@/lib/admin-api': adminApiUrl, '@/lib/blog-store': storeRouteUrl, '@/lib/server-cache': revalidateUrl, '@/lib/server-catalog': catalogUrl, '@/lib/firebase/admin': rateDbUrl, '@/lib/admin-model': adminUrl, '@/lib/blog-keywords': keywordsUrl, '@/lib/blog-products': blogProductsUrl })) source = source.replaceAll(JSON.stringify(name), JSON.stringify(value)).replaceAll("'" + name + "'", JSON.stringify(value));
  return import(dataUrl(source));
}
const adminRoute = await loadBlogRoute('server/api/admin/blog/route.ts');
const generateRoute = await loadBlogRoute('server/api/admin/blog/generate/route.ts');
const productsRoute = await loadBlogRoute('server/api/admin/blog/products/route.ts');
const { ServerRequest } = await import('./helpers/http.mjs');
const request = body => new ServerRequest('https://comparacel.com.br/api/admin/blog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
test('admin blog endpoints require the blog permission before accessing data or OpenAI', async () => {
  globalThis.blogRouteAllowed = false; globalThis.blogRouteCalls = [];
  assert.equal((await adminRoute.GET(new ServerRequest('https://comparacel.com.br/api/admin/blog'))).status, 403);
  assert.equal((await adminRoute.POST(request(valid))).status, 403);
  assert.equal((await generateRoute.POST(request({ topic: 'Pauta', productIds: [] }))).status, 403);
  assert.equal((await productsRoute.POST(request({ topic: 'TV 32' }))).status, 403);
  assert.deepEqual(globalThis.blogRouteCalls, Array.from({ length: 4 }, () => ['auth', 'blog.manage']));
});

test('public editorial pages are native Astro routes', async () => {
  for (const file of ['frontend-astro/src/pages/blog/index.astro', 'frontend-astro/src/pages/blog/sobre.astro', 'frontend-astro/src/pages/blog/[slug].astro', 'frontend-astro/src/pages/blog/sitemap.xml.ts']) assert((await readFile(file, 'utf8')).length > 0, file);
});

test('section product links must belong to selected products and survive saving', () => {
  const sections = [{ heading: 'Modelo A', body: 'Confira a ficha.', productId: 'celular-a' }];
  assert.equal(validateBlogPost({ ...valid, sections }).sections[0].productId, 'celular-a');
  assert.throws(() => validateBlogPost({ ...valid, sections: [{ ...sections[0], productId: '../private' }] }));
  assert.throws(() => validateBlogPost({ ...valid, sections: [{ ...sections[0], productId: 'modelo-inventado' }] }));
});
const selectionUrl = dataUrl(compile(await readFile('lib/blog-product-selection.ts', 'utf8')));
const { blogProductQuery, selectBlogProducts } = await import(selectionUrl);
const television = (id, inches, changes = {}) => ({ id, name: `Smart TV ${inches} Polegadas ${id}`, category: 'televisoes', specs: [{ name: 'Tamanho da tela', display: `${inches} polegadas` }], offers: [{ available: true, url: 'https://example.org/oferta', price: 1000 }], ...changes });
test('catalogue selection respects screen size, active offers, duplicates and the eight-product limit', () => {
  assert.equal(blogProductQuery('Melhor TV 32 Polegadas: Top 8 de 2026'), 'televisao 32 polegadas');
  assert.equal(blogProductQuery('Pauta longa', 'TV 32 Polegadas'), 'televisao 32 polegadas');
  const selected = selectBlogProducts([
    television('tv55', 55), television('tv32', 32), television('tv32', 32),
    television('inactive', 32, { offers: [] }), television('monitor', 32, { category: 'monitores' }),
    ...Array.from({ length: 10 }, (_, i) => television(`tv-${i}`, 32)),
  ], 'Melhor TV 32 Polegadas: Top 8 de 2026');
  assert.equal(selected.length, 8);
  assert.deepEqual(selected.slice(0,2).map(p => p.id), ['tv32', 'tv-0']);
  assert(!selected.some(p => ['tv55', 'inactive', 'monitor'].includes(p.id)));
  assert.deepEqual(selectBlogProducts([television('tv55', 55)], 'TV 32 Polegadas'), []);
});


test('blog supports long catalogue product IDs without allowing paths', () => {
  const id = 'tv-' + 'modelo-'.repeat(45) + '32';
  assert(id.length > 180 && id.length < 400);
  assert.deepEqual(validateBlogPost({ ...valid, productIds: [id] }).productIds, [id]);
  assert.throws(() => validateBlogPost({ ...valid, productIds: ['a'.repeat(401)] }));
});

const refrigerator = (id, name) => ({ id, name, category: 'geladeiras', specs: [], offers: [{ available: true, url: 'https://example.org/oferta', price: 2000 }] });
test('plural product keywords match singular catalogue names and preserve topic requirements', () => {
  const topic = 'Melhores Geladeiras Frost Free: 10 Ótimas Opções';
  const query = blogProductQuery(topic, 'Geladeiras');
  assert.equal(query, 'geladeira frost free');
  assert.equal(blogProductQuery(topic), query);
  const products = [refrigerator('frost', 'Geladeira Frost Free 400 Litros'), refrigerator('manual', 'Geladeira Cycle Defrost 300 Litros')];
  assert.deepEqual(selectBlogProducts(products, query).map(p => p.id), ['frost']);
  assert.deepEqual(selectBlogProducts(products, blogProductQuery('', 'Geladeiras')).map(p => p.id), ['frost', 'manual']);
  assert.equal(blogProductQuery('', 'Notebooks'), 'notebook');
  assert.equal(blogProductQuery('', 'Celulares'), 'celular');
  assert.equal(blogProductQuery('TV 32 polegadas', 'Televisões'), 'televisao 32 polegadas');
});

test('raw dimensions remain enforced after search punctuation normalization', () => {
  const query = blogProductQuery('Escolha uma TV', 'TV 32"');
  assert.deepEqual(selectBlogProducts([television('tv55', 55), television('tv32', 32)], query, 8, 'TV 32"').map(p => p.id), ['tv32']);
});

test('author biography is optional for publication and scheduling, with the length limit preserved', () => {
  for (const authorBio of ['', undefined]) {
    assert.equal(validateBlogPost({ ...valid, status: 'published', reviewed: true, authorBio }).authorBio, '');
    assert.equal(validateBlogPost({ ...valid, status: 'scheduled', reviewed: true, publishAt: new Date(Date.now() + 3600000).toISOString(), authorBio }).authorBio, '');
  }
  assert.throws(() => validateBlogPost({ ...valid, authorBio: 'a'.repeat(801) }));
  assert.throws(() => validateBlogPost({ ...valid, authorBio: {} }));
});
test('visual content preserves supported blocks and rejects unsupported or excessive structures', () => {
  const blocks=[{type:'paragraph',data:{text:'Texto <b>formatado</b>.'}},{type:'header',data:{text:'Detalhes',level:3}},{type:'list',data:{style:'unordered',items:[{content:'Primeiro critério',items:[]}]}},{type:'quote',data:{text:'Confira a ficha.',caption:'Fabricante'}}];
  const saved=validateBlogPost({...valid,introductionBlocks:blocks,sections:[{...valid.sections[0],blocks},valid.sections[1]]});
  assert.deepEqual(saved.introductionBlocks,blocks);
  assert.deepEqual(saved.sections[0].blocks,blocks);
  for(const blocks of [[{type:'raw',data:{html:'<script>alert(1)</script>'}}],[{type:'header',data:{text:'Título',level:1}}],[{type:'list',data:{style:'unordered',items:'invalid'}}],Array.from({length:101},()=>({type:'paragraph',data:{text:'texto'}}))])assert.throws(()=>validateBlogPost({...valid,introductionBlocks:blocks}));
});

test('cover product preference is optional, persists and must belong to the article',()=>{
 assert.equal(validateBlogPost({...valid,coverProductId:'celular-a'}).coverProductId,'celular-a');
 assert.equal(validateBlogPost({...valid,coverProductId:''}).coverProductId,'');
 assert(!('coverProductId' in validateBlogPost(valid)));
 for(const coverProductId of ['other',{},'../private'])assert.throws(()=>validateBlogPost({...valid,coverProductId}));
});


test('CSV preview validates research without calling catalog, generation or daily limits', async () => {
  globalThis.blogRouteAllowed = true; globalThis.blogRouteCalls = [];
  const response = await generateRoute.POST(request({ action: 'import-keywords', keywordCsv: 'Keyword,Volume,Position,Est. Visits,SEO Difficulty\nmelhor console,480,2,251,20' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).keywords[0].keyword, 'melhor console');
  assert.deepEqual(globalThis.blogRouteCalls, [['auth', 'blog.manage']]);
  assert.equal((await generateRoute.POST(request({ topic: 'Console', productIds: [] }))).status, 410);
  globalThis.blogRouteCalls = [];
  const invalid = await generateRoute.POST(request({ action: 'import-keywords', keywordCsv: 'URL,Visits\nhttps://example.org,10', productIds: [] }));
  assert.equal(invalid.status, 400);
  assert.deepEqual(globalThis.blogRouteCalls, [['auth', 'blog.manage']]);
  globalThis.blogRouteAllowed = false;
  assert.equal((await generateRoute.POST(request({action:'import-keywords',keywordCsv:'Keyword\nconsole'}))).status,403);
});

test('manual blog catalog supports categories and validates independent searches', async () => {
 globalThis.blogRouteAllowed=true;globalThis.blogRouteCalls=[];
 const categories=await productsRoute.POST(request({action:'categories'}));
 assert.deepEqual((await categories.json()).categories,[{id:'videogames',name:'Videogames'}]);
 assert.equal((await productsRoute.POST(request({action:'browse',category:'videogames',query:''}))).status,200);
 assert.deepEqual(globalThis.blogBrowseArgs,['videogames','']);
 assert.equal((await productsRoute.POST(request({action:'browse',query:'PlayStation'}))).status,200);
 assert.deepEqual(globalThis.blogBrowseArgs,['','PlayStation']);
 for(const body of [{action:'browse'},{action:'browse',category:'../private'},{action:'browse',query:'x'.repeat(121)}])assert.equal((await productsRoute.POST(request(body))).status,400);
 globalThis.blogRouteAllowed=false;
 assert.equal((await productsRoute.POST(request({action:'categories'}))).status,403);
});
