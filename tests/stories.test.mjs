import test from 'node:test';import assert from 'node:assert/strict';import {readFile,writeFile} from 'node:fs/promises';import ts from 'typescript';
const compile=s=>ts.transpileModule(s.replace(/from '([^']+)'/g,(_,name)=>'from '+JSON.stringify(name)).replace("import 'server-only';",'import "server-only";'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const admin=data(compile(await readFile('lib/admin-model.ts','utf8')));
const blog=data(compile(await readFile('lib/blog-model.ts','utf8')).replaceAll('"./admin-model"',JSON.stringify(admin)));
const model=data(compile(await readFile('lib/story-model.ts','utf8')).replaceAll('"./admin-model"',JSON.stringify(admin)).replaceAll('"./blog-model"',JSON.stringify(blog)));
const {validateStory,isPublicStory}=await import(model);
const {renderStory}=await import(data(compile(await readFile('lib/story-html.ts','utf8'))));
const valid={slug:'como-comparar',articleSlug:'guia-de-compra',title:'Como comparar antes de comprar',description:'Dicas de compra',author:'Equipe ComparaCel',posterUrl:'https://example.org/poster.webp',slides:Array.from({length:6},(_,i)=>({heading:'Critério '+i,body:'Compare os dados e confira o modelo exato antes da compra.',imageUrl:'https://example.org/image.webp',imageAlt:'Foto do produto',productId:'',fit:'contain'})),status:'draft',reviewed:false,revision:0};
test('story validation enforces compact complete slides, review, safe URLs and legacy-safe revisions',()=>{
 assert.equal(validateStory(valid).slides.length,6);assert.equal(validateStory(valid).coverBackground,true);assert.equal(validateStory({...valid,coverBackground:false}).coverBackground,false);assert.equal(validateStory(valid).slides[0].imageUrl,valid.slides[0].imageUrl);assert.equal(validateStory({...valid,status:'published',reviewed:true}).status,'published');
 for(const change of [{slides:valid.slides.slice(0,3)},{slides:[{...valid.slides[0],body:'x'.repeat(181)},...valid.slides.slice(1)]},{status:'published'},{status:'published',reviewed:true,author:''},{posterUrl:'javascript:alert(1)'},{slides:[{...valid.slides[0],imageUrl:'https://user:password@example.org/private'},...valid.slides.slice(1)]},{revision:-1},{articleSlug:'../private'}])assert.throws(()=>validateStory({...valid,...change}));
 assert(!isPublicStory({...valid,publishAt:new Date().toISOString()}));assert(isPublicStory({...valid,status:'published',reviewed:true,publishAt:'2020-01-01'}));assert(!isPublicStory({...valid,status:'published',reviewed:true,publishAt:'2099-01-01'}));
});
test('AMP renderer isolates HTML, uses self canonical, metadata, one final internal CTA and no affiliate URLs',async()=>{
 const value={...valid,title:'Dicas <seguras> & úteis',updatedAt:'2026-10-25T00:00:00Z',publishAt:'2026-10-25T00:00:00Z',createdAt:'2026-10-25T00:00:00Z'};
 const html=renderStory(value);assert.match(html,/Dicas &lt;seguras&gt; &amp; úteis/);assert.match(html,/<html amp lang="pt-BR">/);assert.match(html,/rel="canonical" href="https:\/\/comparacel.com.br\/stories\/como-comparar"/);assert.equal((html.match(/<amp-story-page id=/g)||[]).length,6);assert.equal((html.match(/<amp-story-page-outlink /g)||[]).length,1);assert.match(html,/utm_source=web_story/);assert(!html.includes('javascript:'));assert(!html.includes('/api/admin/'));assert.match(html,/application\/ld\+json/);assert(html.indexOf('src="https://example.org/poster.webp"')>0);
 assert.equal((html.match(/<amp-img src="https:\/\/example.org\/poster.webp"/g)||[]).length,6);const individual=renderStory({...value,coverBackground:false});assert.equal((individual.match(/<amp-img src="https:\/\/example.org\/image.webp"/g)||[]).length,6);
 await writeFile('/tmp/comparacel-story-amp.html',html);
});
const generator=data(compile(await readFile('lib/openai-stories.ts','utf8')).replace('import "server-only";','').replaceAll('"./admin-model"',JSON.stringify(admin)).replaceAll('"./story-model"',JSON.stringify(model)));
const {generateStory}=await import(generator);
test('OpenAI adapts only supplied article facts and preserves real product references without publishing',async()=>{
 const original=global.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture';let calls=0;
 try{global.fetch=async(url,options)=>{calls++;const request=JSON.parse(options.body);assert.equal(request.store,false);assert(!request.tools);assert.match(request.instructions,/SOMENTE fatos do artigo/);assert.equal(JSON.parse(request.input).products[0].key,'p1');return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({title:valid.title,description:valid.description,slides:valid.slides.map((s,i)=>({...s,product:i===1?'p1':'none'}))})}]}]});};
 const result=await generateStory({slug:valid.articleSlug,title:'Artigo revisado',introduction:'Informações confirmadas.',sections:[],author:'Equipe',coverUrl:'https://example.org/capa.webp',coverAlt:'Capa'},[{id:'modelo-real',name:'Modelo real',imageUrl:'https://example.org/produto.webp'}]);assert.equal(result.story.status,'draft');assert.equal(result.story.reviewed,false);assert.equal(result.story.slides[1].productId,'modelo-real');assert.equal(result.story.slides[1].fit,'contain');assert.equal(calls,1);
 global.fetch=async()=>Response.json({status:'incomplete'});await assert.rejects(generateStory({sections:[]},[]),e=>e.status===502);
 }finally{global.fetch=original;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}
});

const dbStub=data('export function getAdminDatabase(){return globalThis.storyDb;}');
const mediaStub=data('export async function checkStoryPoster(){globalThis.posterChecked=true;}');
const blogStoreStub=data('export async function readBlogPost(slug,publicOnly=true){return globalThis.storyArticle&&(slug===globalThis.storyArticle.slug)&&(!publicOnly||globalThis.storyArticle.published)?globalThis.storyArticle:null;}');
let storeSource=compile(await readFile('lib/story-store.ts','utf8')).replace('import "server-only";','');for(const [key,url]of Object.entries({'./firebase/admin':dbStub,'./admin-model':admin,'./blog-model':blog,'./story-model':model,'./story-media':mediaStub,'./blog-store':blogStoreStub}))storeSource=storeSource.replaceAll(JSON.stringify(key),JSON.stringify(url));
const {saveStory}=await import(data(storeSource));
test('story persistence prevents collisions, validates source products, verifies poster and preserves withdrawal',async()=>{
 const docs=new Map();globalThis.storyArticle={slug:valid.articleSlug,productIds:['real'],published:true};globalThis.storyDb={doc:path=>({path}),collection:()=>({doc:()=>({path:'audit/'+docs.size})}),runTransaction:fn=>fn({get:async ref=>({data:()=>docs.get(ref.path)}),set:(ref,value)=>docs.set(ref.path,value)})};
 try{const saved=await saveStory(valid,{uid:'editor'});assert.equal(saved.revision,1);await assert.rejects(saveStory(valid,{uid:'editor'}),e=>e.status===409);await assert.rejects(saveStory({...saved,slides:[{...saved.slides[0],productId:'not-selected'},...saved.slides.slice(1)]},{uid:'editor'}));
 const published=await saveStory({...saved,status:'published',reviewed:true},{uid:'editor'});assert.equal(globalThis.posterChecked,true);assert(isPublicStory(published));const withdrawn=await saveStory({...published,status:'draft',reviewed:false},{uid:'editor'});assert(!isPublicStory(withdrawn));assert.equal(withdrawn.publishAt,'');globalThis.storyArticle.published=false;await assert.rejects(saveStory({...withdrawn,status:'published',reviewed:true},{uid:'editor'}));
 }finally{delete globalThis.storyDb;delete globalThis.storyArticle;delete globalThis.posterChecked;}
});
test('all story admin endpoints require blog permission before accessing data or paid APIs',async()=>{
 const api=data('export const adminHeaders={};export async function requireAdministrator(r,p){if(p!=="blog.manage")throw new Error("permission missing");const e=new Error("Login required");e.status=401;throw e;}export function readAdminJson(){throw new Error("must not read");}export function adminFailure(e){return Response.json({error:e.message},{status:e.status||500});}');
 const mocks={'@/lib/admin-api':api,'@/lib/story-store':data('export function listStories(){throw Error("must not read");}export function saveStory(){throw Error("must not save");}'),'@/lib/blog-store':data('export function readBlogPost(){throw Error("must not read");}'),'@/lib/blog-products':data('export function readBlogProducts(){throw Error("must not read");}'),'@/lib/openai-stories':data('export function generateStory(){throw Error("must not pay");}'),'@/lib/firebase/admin':dbStub,'@/lib/admin-model':admin,'@/lib/story-media':data('export function prepareStoryPoster(){throw Error("must not fetch");}'),'@/lib/server-cache':data('export function revalidatePath(){}'),'@/lib/http':import.meta.resolve('./helpers/http.mjs')};
 for(const path of ['stories','stories/generate','stories/poster']){let source=compile(await readFile('server/api/admin/'+path+'/route.ts','utf8'));for(const [key,url]of Object.entries(mocks))source=source.replaceAll(JSON.stringify(key),JSON.stringify(url));const handlers=await import(data(source));for(const method of ['GET','POST'])if(handlers[method])assert.equal((await handlers[method](new Request('https://example.org/api/admin/'+path,{method}))).status,401);}
});

const mediaStorage=data('export function getAdminBucket(){return {file:()=>({save:async bytes=>{globalThis.storyPosterBytes=bytes;}})};}');
let realMedia=compile(await readFile('lib/story-media.ts','utf8')).replace('import "server-only";','');for(const [key,url]of Object.entries({'sharp':import.meta.resolve('sharp'),'node:crypto':'node:crypto','./firebase/admin':mediaStorage,'./laravel-storage':data('export async function getDownloadURL(){return "https://example.org/poster.webp";}'),'./admin-model':admin}))realMedia=realMedia.replaceAll(JSON.stringify(key),JSON.stringify(url));
const {prepareStoryPoster}=await import(data(realMedia));
test('reused poster rejects landscape photos instead of adding empty bars; portrait fills 3:4',async()=>{
 const sharp=(await import('sharp')).default,original=global.fetch;
 try{const landscape=await sharp({create:{width:400,height:200,channels:3,background:'#345678'}}).png().toBuffer();global.fetch=async()=>new Response(landscape,{headers:{'Content-Type':'image/png'}});await assert.rejects(prepareStoryPoster('https://api.comparacel.com.br/api/v1/media/'+'a'.repeat(64)),e=>e.message.includes('Gerar capa vertical com IA'));assert(!globalThis.storyPosterBytes);
 const portrait=await sharp({create:{width:300,height:600,channels:3,background:'#345678'}}).png().toBuffer();global.fetch=async()=>new Response(portrait,{headers:{'Content-Type':'image/png'}});await prepareStoryPoster('https://api.comparacel.com.br/api/v1/media/'+'a'.repeat(64));const meta=await sharp(globalThis.storyPosterBytes).metadata();assert.equal(meta.width,768);assert.equal(meta.height,1024);
 }finally{global.fetch=original;delete globalThis.storyPosterBytes;}
});


test('cover background updates general slides while product slides retain their own photos and fit',()=>{
 const story={...valid,slides:[valid.slides[0],{...valid.slides[1],productId:'produto-real',imageUrl:'https://example.org/product-photo.webp',fit:'contain'},...valid.slides.slice(2)]};const html=renderStory(story);assert.equal((html.match(/<amp-img src="https:\/\/example.org\/poster.webp"/g)||[]).length,5);assert.match(html,/class="visual contain"><amp-img src="https:\/\/example.org\/product-photo.webp"/);assert.equal(story.slides[1].imageUrl,'https://example.org/product-photo.webp');
});
