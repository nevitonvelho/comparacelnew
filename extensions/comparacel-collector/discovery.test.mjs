import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const context={URL,URLSearchParams};
vm.runInNewContext(await readFile(new URL('./discovery-core.js',import.meta.url),'utf8'),context);
const core=context.comparacelDiscovery;
const target={product_name:'Samsung Galaxy S25 256 GB Preto'};
test('confere modelo, armazenamento, cor, geração e voltagem',()=>{
 assert.equal(core.matches('Smartphone Samsung Galaxy S25 256GB Preto novo',target),true);
 for(const title of ['Samsung Galaxy S24 256GB Preto','Samsung Galaxy S25 128GB Preto','Samsung Galaxy S25 Ultra 256GB Preto','Samsung Galaxy S25 256GB Azul','Samsung Galaxy S25 256GB Preto usado'])assert.equal(core.matches(title,target),false,title);
 assert.equal(core.matches('Apple iPhone 16 128GB Preto',{product_name:'Apple iPhone 15 128GB Preto'}),false);
 assert.equal(core.matches('Ar Elgin Eco 9000 BTUs 220V',{product_name:'Ar Elgin Eco 9000 BTUs 127V'}),false);
});
test('identifica anúncios, distingue catálogo e valida afiliados',()=>{
 assert.equal(core.identity('mercado-livre','https://www.mercadolivre.com.br/p/MLB12345678?wid=MLB87654321'),'MLB87654321');
 assert.equal(core.identity('mercado-livre','https://www.mercadolivre.com.br/p/MLB12345678'),'catalog:MLB12345678');
 assert.equal(core.identity('amazon','https://www.amazon.com.br/gp/aw/d/B012345678'),'B012345678');
 assert.equal(core.affiliate('amazon','https://www.amazon.com.br/dp/B012345678?tag=owner-20','B012345678'),true);
 assert.equal(core.affiliate('amazon','https://www.amazon.com.br/dp/B012345679?tag=owner-20','B012345678'),false);
 assert.equal(core.affiliate('mercado-livre','https://meli.la/owner','MLB12345678'),true);
 assert.equal(core.affiliate('mercado-livre','https://meli.la.evil.test/owner','MLB12345678'),false);
});
test('deduplica, ordena vendas e preço e identifica envio',()=>{
 const first={marketplace:'amazon',url:'https://www.amazon.com.br/dp/B012345678',price:100,sales:20};
 const second={...first,url:'https://www.amazon.com.br/dp/B012345679',price:90,sales:30};
 assert.deepEqual(Array.from(core.rank([first,second,first]),i=>i.price),[90,100]);
 assert.equal(core.shippingOrigin('Enviado do Brasil'),'domestic');
 assert.equal(core.shippingOrigin('Enviado da China'),'international');
 assert.equal(core.shippingOrigin('Fabricado na China'),'unknown');
});

test('Magazine Luiza recognizes only the expected storefront affiliate for the captured product',()=>{
 const url='https://www.magazinevoce.com.br/magazinecomparacel/geladeira/p/240733300/ed/ref2/?seller_id=magazineluiza';
 assert.equal(core.identity('magalu',url),'MAG240733300');
 assert.equal(core.affiliate('magalu',url,'MAG240733300'),true);
 for(const invalid of [url.replace('240733300','240733301'),url.replace('magazinecomparacel','magazineoutraconta'),url.replace('magazinevoce.com.br','magazinevoce.com.br.evil.test')])assert.equal(core.affiliate('magalu',invalid,'MAG240733300'),false);
});

test('restored searches keep only two distinct candidates for Amazon and Mercado Livre, removing restored Magalu candidates',async()=>{
 const workflow=(await readFile(new URL('./discovery.js',import.meta.url),'utf8')).split('function selectionNotice')[0];
 const context={document:{},setTimeout,comparacelDiscovery:core};
 vm.runInNewContext(workflow,context);
 const candidates=['mercado-livre','amazon','magalu'].flatMap(marketplace=>Array.from({length:4},(_,i)=>({marketplace,selected:true,imported:false,capture:null,url:marketplace==='amazon'?`https://www.amazon.com.br/dp/B01234567${i}`:marketplace==='magalu'?`https://www.magazinevoce.com.br/magazinecomparacel/produto/p/24073330${i}/ed/ref2/`:`https://produto.mercadolivre.com.br/MLB-${12345678+i}-produto`})));
 context.candidates=candidates;
 vm.runInNewContext('state.candidates=candidates;repairSelection();',context);
 assert.equal(vm.runInNewContext('state.candidates.length',context),4);
 for(const marketplace of ['mercado-livre','amazon'])assert.equal(vm.runInNewContext(`selectionCount('${marketplace}')`,context),2);
});

test('all stores search the complete catalogue title, including punctuation and model suffix',()=>{
 const tv={product_name:'Philips, Smart TV, 32 HD, 32PHG6910/78, HDR10, HDMI, USB, Dolby Audio, Wi-Fi',brand_name:'Philips',specs:[{name:'Modelo',value:'32PHG6910/78'}]};
 for(const store of ['amazon','mercado-livre','magalu']){
  assert.equal(core.searchTerms(tv,store),tv.product_name);
  assert.equal(core.searchTerms(tv,store,true),tv.product_name,'no shortened alternative query');
 }
 assert.equal(new URL(core.searchUrl(tv,'amazon')).searchParams.get('k'),tv.product_name);
 const magalu=new URL(core.searchUrl(tv,'magalu')).pathname.split('/busca/')[1].replace(/\/$/,'');
 assert.equal(magalu.split('+').map(decodeURIComponent).join(' '),tv.product_name);
 assert.equal(new URL(core.searchUrl(tv,'magalu',true)).hostname,'www.magazineluiza.com.br');
 assert.equal(core.searchTerms({name:'Cafeteira TRES Passione Preta 127V'}),'Cafeteira TRES Passione Preta 127V');
});

test('same model remains compatible when store omits marketing text and regional suffix',()=>{
 const tv={product_name:'Philips, Smart TV, 32 HD, 32PHG6910/78, HDR10, HDMI, USB, Dolby Audio, Wi-Fi'};
 for(const title of ['Smart TV Philips 32PHG6910 32 HD','TV Philips 32PHG6910/78 32 polegadas'])assert.equal(core.matches(title,tv),true,title);
 for(const title of ['Smart TV Philips 32PHG6900 32 HD','Smart TV Philips 32 HD','Smart TV Philips 32PHG6910 40 HD','Smart TV Philips 32PHG6910 32 HD usada'])assert.equal(core.matches(title,tv),false,title);
 assert.equal(core.matches('Samsung Galaxy S25 256GB Preto',{product_name:'Samsung Galaxy S25 256GB Preto 5G HDR10 Dolby Audio Wi-Fi'}),true);
 assert.equal(core.matches('Samsung Galaxy S25 128GB Preto',{product_name:'Samsung Galaxy S25 256GB Preto 5G HDR10 Dolby Audio Wi-Fi'}),false);
});

test('general recommendations consider both sales and the cheapest observed offer',()=>{
 const items=[{marketplace:'amazon',url:'https://www.amazon.com.br/dp/B012345678',sales:1000,price:300},{marketplace:'amazon',url:'https://www.amazon.com.br/dp/B012345679',sales:900,price:280},{marketplace:'amazon',url:'https://www.amazon.com.br/dp/B012345680',sales:10,price:200}];
 assert.deepEqual(Array.from(core.recommend(items).slice(0,2),i=>i.price),[300,200]);
});

test('page reader waits only after failure, reloads twice and stops after three attempts',async()=>{
 const source=await readFile(new URL('./discovery.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function readWithReload('),source.indexOf('async function execute('));
 const delays=[];let reloads=0,reads=0;
 const ctx={paused:false,storeGate:()=>false,message:()=>{},save:async()=>{},sleep:async ms=>delays.push(ms),editTab:fn=>fn(),waitTab:async()=>{},paceStore:async()=>{},chrome:{tabs:{get:async()=>({url:''}),reload:async()=>{reloads++;}}}};
 vm.runInNewContext(code,ctx);
 assert.equal(await ctx.readWithReload(1,async()=>{if(++reads<3)throw new Error('not ready');return 'affiliate';},'Teste'),'affiliate');
 assert.equal(reads,3);assert.equal(reloads,2);assert.equal(delays.length,2);assert(delays.every(ms=>ms===5000));
 delays.length=0;assert.equal(await ctx.readWithReload(1,async()=> 'ready','Teste'),'ready');assert.equal(delays.length,0,'ready pages have no artificial five-second delay');
 reads=0;reloads=0;await assert.rejects(ctx.readWithReload(1,async()=>{reads++;throw new Error('unavailable');},'Teste'),/3 tentativas/);assert.equal(reads,3);assert.equal(reloads,2);
});

test('atualização automática prioriza menor preço e usa vendas só no desempate',()=>{
 const listing=(id,price,sales)=>({marketplace:'amazon',url:`https://www.amazon.com.br/dp/${id}`,price,sales});
 const result=core.automaticCandidates([listing('B012345678',500,900),listing('B012345679',200,10),listing('B012345680',200,20),listing('B012345681',null,1000)]);
 assert.deepEqual(Array.from(result,item=>item.price),[200,200,500,null]);
 assert.equal(result[0].sales,20);
});

test('busca apenas lojas com afiliado faltante do produto cadastrado',()=>{
 const target={links:[{marketplace:'amazon',product_url:'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20'},{marketplace:'mercado-livre',product_url:'https://meli.la/exemplo'},{marketplace:'magalu',product_url:'https://www.magazineluiza.com.br/fogao/p/240733301/ed/foga/'}]};
 assert.deepEqual(Array.from(core.missingAffiliateStores(target)),[]);
 target.links[0].product_url='https://www.amazon.com.br/dp/B012345678';
 assert.deepEqual(Array.from(core.missingAffiliateStores(target)),['amazon']);
 target.links[2].product_url='https://www.magazinevoce.com.br/magazinecomparacel/fogao/p/240733301/ed/foga/';
 assert.deepEqual(Array.from(core.missingAffiliateStores(target)),['amazon']);
});


test('modelo da ficha ajuda a comparar resultados sem substituir o título pesquisado',()=>{
 const target={product_name:'Cafeteira 3 Corações TRES Espresso e Multibebidas Passione Preta 127V Com Cápsulas',brand_name:'3 Corações',specs:[{name:'Modelo',value:'Passione'}]};
 for(const store of ['amazon','mercado-livre','magalu'])assert.equal(core.searchTerms(target,store),target.product_name);
 assert.equal(core.matches('Cafeteira TRES Passione Preta 127V',target),true,'same explicit model survives a short marketplace title');
 assert.equal(core.matches('Cafeteira TRES Passione Preta 127V', {product_name:'Cafeteira Passione Preto 127V'}),true);
 for(const text of ['Usado','Usado - Como novo','Recondicionado','Seminovo','Mostruário'])assert.equal(core.listingCondition(text),'used');
});

test('KaBuM AP 310 accepts the same model but never generic bandwidth or another router',()=>{
 const target={product_name:'Access Point Intelbras AP 310, 300Mbps - 4750008'};
 assert.equal(core.matches('Access Point Intelbras Ap310 300Mbps',target),true);
 for(const title of ['Mercusys MW301R roteador multimodo sem fio 300Mbps','Roteador Access Point 300mbps AP300 Intelbras','Repetidor Wi-Fi 300Mbps 4 Antenas RJ45 Access Point','Access Point Intelbras AP 360 300Mbps'])assert.equal(core.matches(title,target),false,title);
});

test('reads useful content before all marketplace resources finish and adds no fixed wait',async()=>{
 const source=await readFile(new URL('./discovery.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function waitTab('),source.indexOf('// Try ready content'));
 const waits=[];let status='loading',checks=0;
 const ctx={Date,paused:false,sleep:async ms=>waits.push(ms),execute:async()=>{checks++;return true;},chrome:{tabs:{get:async()=>({id:1,status})}}};
 vm.runInNewContext(code,ctx);
 await ctx.waitTab(1);assert.equal(checks,1);assert.equal(waits.length,0);
 status='complete';await ctx.waitTab(1);assert.equal(checks,1);assert.equal(waits.length,0);
});

test('automatic checkpoints do not serialize the complete catalogue repeatedly',async()=>{
 const source=await readFile(new URL('./discovery.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function save()'),source.indexOf('function renderGroups()'));
 const writes=[],groups=Array.from({length:2395},(_,id)=>({id,name:'Produto '+id}));
 const ctx={$:()=>({value:'single'}),selectedMarketplace:()=> 'all',marketplaces:['mercado-livre','amazon'],searchResults:()=>({current:null,recent:[]}),persistedGroups:undefined,storageKey:'test',config:{site:'http://localhost:3000'},state:{groups,generalRun:true,generalBatch:{ids:['one'],cursor:0},drafts:{}},rememberProduct:()=>{},target:()=>null,chrome:{storage:{local:{set:async value=>writes.push(value)}}}};
 vm.runInNewContext(code,ctx);
 await ctx.save();await ctx.save();
 assert.equal(writes[0]['test:catalog'].groups.length,2395);
 assert.equal(Object.hasOwn(writes[1],'test:catalog'),false);
 assert.equal(Object.hasOwn(writes[1].test,'groups'),false);
 assert.equal(writes[1]['comparacel:automation-progress'].processed,0);
});

test('single-link queue includes KaBuM and preserves existing affiliate stores',()=>{
 const kabum={id:'kabum-only',links:[{marketplace:'kabum',product_url:'https://www.kabum.com.br/produto/123'}]};
 const one={id:'amazon-only',links:[{marketplace:'amazon',product_url:'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20'}]};
 const two={id:'two-links',links:[...one.links,{marketplace:'mercado-livre',product_url:'https://meli.la/exemplo'}]};
 assert.deepEqual(Array.from(core.singleLinkProducts([kabum,one,two]),item=>item.id),['kabum-only','amazon-only']);
 assert.deepEqual(Array.from(core.missingAffiliateStores(one)),['mercado-livre']);
 assert.deepEqual(Array.from(core.missingAffiliateStores(kabum)),['mercado-livre','amazon']);
 assert.equal(core.affiliateCoverage({...one,links:[...one.links,...one.links]}).affiliates,1,'duplicate rows do not count twice');
});

test('official Magalu fallback retains product, seller and owned storefront affiliation',()=>{
 const official='https://www.magazineluiza.com.br/geladeira-midea/p/240733300/ed/ref2/?seller_id=lojaparceira';
 const affiliate=core.magaluAffiliate(official);
 assert.equal(affiliate,'https://www.magazinevoce.com.br/magazinecomparacel/geladeira-midea/p/240733300/ed/ref2/?seller_id=lojaparceira');
 assert.equal(core.magaluProductUrl(affiliate),official);
 assert.equal(core.identity('magalu',affiliate),core.identity('magalu',official));
 assert.equal(core.magaluAffiliate(official.replace('magazineluiza.com.br','evil.example')),null);
 assert.equal(core.magaluAffiliate(affiliate.replace('magazinecomparacel','magazineoutraconta')),null);
});

test('automatic candidate analysis accepts different wording and missing fields before server validation',()=>{
 const target={product_name:'Ar-condicionado Split Samsung Inverter Windfree Ai 12.000 Btus Frio Sem Vento AR12DYFAAWKNAZ Branco',brand_name:'Samsung'};
 assert.equal(core.offerCandidate('Ar Condicionado Samsung WindFree AI 12000 BTU/h AR12DYFAAWKNAZ 220V',target,'Samsung'),true);
 assert.equal(core.offerCandidate('Samsung Windfree AI Inverter 12000 BTUs',target,'Samsung'),true);
 assert.equal(core.offerCandidate('Suporte para Samsung Windfree AI 12000 BTUs',target,'Samsung'),false);
 assert.equal(core.offerCandidate('Samsung Windfree AI 12000 BTUs',target,'Elgin'),false);
 assert.equal(core.offerCandidate('Samsung Galaxy S25 128GB Preto',{product_name:'Samsung Galaxy S25 256GB Preto',brand_name:'Samsung'},'Samsung'),false);
});

test('upgrading excludes products waiting only for Magalu',()=>{
 const partial={id:'partial',links:[{marketplace:'amazon',product_url:'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20'},{marketplace:'mercado-livre',product_url:'https://meli.la/saved'}]};
 const fresh={id:'fresh',links:[{marketplace:'kabum',product_url:'https://www.kabum.com.br/produto/123'}]};
 const previous={ids:['partial','fresh'],cursor:0,current:'partial',pending:{'partial:magalu':'Site verification'}};
 assert.deepEqual(Array.from(core.resumeQueueIds([partial,fresh],core.singleLinkProducts([partial,fresh]),previous)),['fresh']);
});

test('opens the closest search title before cheaper weak matches and excludes another known model',()=>{
 const target={product_name:'Access Point Intelbras AP 310 300Mbps',brand_name:'Intelbras'};
 const listing=(id,title,price)=>({marketplace:'amazon',url:`https://www.amazon.com.br/dp/${id}`,title,price});
 const ranked=core.automaticCandidates([
  listing('B000000001','Access Point Intelbras AP 300 300Mbps',50),
  listing('B000000002','Access Point Intelbras 300Mbps',70),
  listing('B000000003','Intelbras Access Point AP310 300Mbps',300),
 ],target);
 assert.equal(ranked[0].url.endsWith('B000000003'),true);
 assert.equal(ranked.some(item=>item.url.endsWith('B000000001')),false);
 assert(ranked.every(item=>core.offerSimilarity(item.title,target)>=45));
});

test('ranking retains the candidate object used to persist the captured affiliate',()=>{
 const candidate={marketplace:'amazon',title:'Samsung Galaxy S25 256GB Preto',url:'https://www.amazon.com.br/dp/B012345678',price:100};
 const ranked=core.automaticCandidates([candidate],{product_name:candidate.title});
 ranked[0].affiliateUrl='https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20';
 assert.equal(candidate.affiliateUrl,ranked[0].affiliateUrl);
});

test('synchronizes a 606-product execution with 2364 eligible products without resetting progress',()=>{
 const previous={ids:Array.from({length:606},(_,i)=>'p'+i),cursor:14,updated:5};
 const eligible=Array.from({length:2364},(_,i)=>({id:'p'+i}));
 const synchronized=core.syncQueueIds(previous,eligible);
 assert.equal(synchronized.length,2364);assert.equal(new Set(synchronized).size,2364);
 assert.equal(previous.cursor,14);assert.equal(previous.updated,5);assert.equal(previous.ids.length,606);
});

test('preço ausente esgota a leitura como descarte, sem bloquear a loja',async()=>{
 const source=await readFile(new URL('./discovery.js',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf('async function readWithReload('),source.indexOf('async function execute('));
 const sandbox={paused:false,storeGate:()=>false,message:()=>{},save:async()=>{},sleep:async()=>{},editTab:async fn=>fn(),paceStore:async()=>{},chrome:{tabs:{get:async()=>({url:''}),reload:async()=>{}}},waitTab:async()=>{}};
 vm.runInNewContext(fn+';globalThis.read=readWithReload;',sandbox);
 let attempts=0;
 await assert.rejects(sandbox.read(1,async()=>{attempts++;throw new Error('O preço principal não está disponível na página.');},'Lendo produto'),error=>error.code==='CANDIDATE_UNAVAILABLE');
 assert.equal(attempts,3);
 await assert.rejects(sandbox.read(1,async()=>{throw new Error('Falha inesperada de conexão');},'Lendo produto'),error=>!error.code);
});

test('não abre outro cooler Rise Mode com código de fabricante diferente',()=>{assert.equal(core.offerSimilarity('Air Cooler Gamer Rise Mode Storm 8 Black ARGB AMD Intel 120mm Preto RM-ACST-ARGB-B',{product_name:'Air Cooler Gamer Rise Mode X2 Intel 120mm Preto e Azul RM-ACX-02-BB'}),0);});


test('retoma pendências específicas da Magalu sem exigir falta na Amazon ou no Mercado Livre',()=>{
 const product={id:'magalu-pending',links:[{marketplace:'amazon',product_url:'https://www.amazon.com.br/dp/B012345678?tag=comparacel06-20'},{marketplace:'mercado-livre',product_url:'https://meli.la/exemplo'}]};
 const previous={ids:[product.id],cursor:1,pending:{'magalu-pending:magalu':'Aguardando'},current:null};
 assert.deepEqual(Array.from(core.resumeQueueIds([product],[product],previous,['magalu'])),[product.id]);
});


test('uma aba ociosa não sobrescreve a execução ativa de outra aba',async()=>{
 const source=await readFile(new URL('./discovery.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function save()'),source.indexOf('const mustStopAutomation'));
 const writes=[];const ctx={state:{generalRun:false,automationTabId:22},chrome:{storage:{local:{get:async()=>({'comparacel:automation-progress':{status:'running',automationTabId:11,updatedAt:Date.now()}}),set:async value=>writes.push(value)}}}};
 vm.runInNewContext(code,ctx);await ctx.save();assert.equal(writes.length,0);
});

test('tries at most five distinct candidates and resumes after rejected candidates',()=>{
 const target={product_name:'Samsung Galaxy S25 256GB Preto'};
 const items=Array.from({length:13},(_,i)=>({marketplace:'amazon',url:`https://www.amazon.com.br/dp/B${String(i).padStart(9,'0')}`,title:target.product_name,price:100+i}));
 const first=core.nextAutomaticCandidates(items,target);
 assert.equal(first.length,5);
 const attempted=first.slice(0,2).map(item=>core.identity(item.marketplace,item.url));
 const rest=core.nextAutomaticCandidates(items,target,attempted);
 assert.equal(rest.length,3);
 assert.equal(rest[0].url,first[2].url);
 assert.equal(core.nextAutomaticCandidates(items,target,first.map(item=>core.identity(item.marketplace,item.url))).length,0);
});

test('search URLs enrich missing brand and manufacturer model without inventing variants',()=>{
 const product={product_name:'Ar Condicionado Split Hi Wall Inverter Smart Voice AI 12.000 Btus Frio 220v R-32',brand_name:'LG',specs:[{name:'Modelo',value:'S3-Q12JA31A'},{name:'Cor',value:'Branco'}]};
 const terms=core.searchTerms(product);
 assert.equal(terms,product.product_name+' LG S3-Q12JA31A');
 for(const store of ['amazon','magalu','mercado-livre']){
  const url=core.searchUrl(product,store);
  assert(url.includes(encodeURIComponent('S3-Q12JA31A')));
 }
 assert.equal(new URL(core.searchUrl(product,'amazon')).searchParams.get('k'),terms);
 const generic={product_name:'Liquidificador Arno Power Max',brand_name:'Arno',specs:[{name:'Modelo',value:'LN50'},{name:'Cor',value:'Preto'},{name:'Voltagem',value:'127V'}]};
 assert.equal(core.searchTerms(generic),'Liquidificador Arno Power Max LN50');
 assert.equal(core.searchTerms({...generic,product_name:'Liquidificador Arno LN50',specs:[{name:'Modelo',value:'LN60'}]}),'Liquidificador Arno LN50');
 assert.equal(core.searchTerms({product_name:'Ar Condicionado Kian 9000 BTUs',specs:[{name:'Modelo',value:'33.385'}]}),'Ar Condicionado Kian 9000 BTUs');
 assert.equal(core.searchTerms({product_name:'Mouse sem fio',brand_name:'Logitech',specs:[{name:'Modelo',value:'M185'}]}),'Mouse sem fio Logitech M185');
 assert.equal(core.searchTerms({product_name:'Cafeteira TRES Passione',specs:[{name:'Modelo',value:'https://example.com'}]}),'Cafeteira TRES Passione');
});


test('reuses search results with different wording without attaching them to the searched product',()=>{
 const target={product_name:'Relógio inteligente Apple Watch Ultra 2 Titânio'};
 const items=Array.from({length:7},(_,i)=>({marketplace:'amazon',url:`https://www.amazon.com.br/dp/B${String(i).padStart(9,'0')}`,title:'Smartwatch Samsung Galaxy Fit3',price:100+i}));
 assert.equal(core.nextAutomaticCandidates(items,target,[],false).length,0);
 const candidates=core.nextAutomaticCandidates(items,target,[],true);
 assert.equal(candidates.length,5);
 assert.equal(core.offerFamilyCandidate(candidates[0].title,target),false);
 assert.equal(core.nextAutomaticCandidates(items,target,candidates.map(c=>core.identity(c.marketplace,c.url)),true).length,0);
});
test('Magalu empty searches can retry a shorter title on the official site',()=>{
 const target={product_name:'Apple Watch Ultra 2 GPS + Cellular, Caixa Natural de Titânio 49mm Pulseira Oceano'};
 const url=new URL(core.searchUrl(target,'magalu',true,true));
 assert.equal(url.hostname,'www.magazineluiza.com.br');
 assert.equal(decodeURIComponent(url.pathname),'/busca/Apple+Watch+Ultra+2+GPS+Cellular/');
});

test('accessories and non-new listings naming the model are never the catalog product',()=>{
 const target={product_name:'Smartphone Samsung Galaxy S24 Ultra 256GB Preto',brand_name:'Samsung'};
 for(const title of ['Kit Capa + Película Samsung Galaxy S24 Ultra','Capinha Silicone Galaxy S24 Ultra Preta','Samsung Galaxy S24 Ultra 256GB Preto Vitrine','Samsung Galaxy S24 Ultra 256GB Recondicionado'])
  assert.equal(core.offerFamilyCandidate(title,target,'Samsung'),false,title);
 assert.equal(core.matches('Película Galaxy S24 Ultra Vidro Temperado',target),false);
 assert.equal(core.offerCandidate('Samsung Galaxy S24 Ultra 5G 256GB Preto',target,'Samsung'),true);
});

test('a different brand sharing generic cooler words is not the catalog product',()=>{
 const target={product_name:'Air Cooler Gamer Rise Mode Storm 8 Black, ARGB, AMD/Intel, 120mm, Preto - RM-ACST-ARGB-B',brand_name:'Rise Mode'};
 assert.equal(core.offerFamilyCandidate('Air Cooler Mach1 Boreal, Digital, Amd e Intel, 120mm, Preto - B40 Dig V2',target,''),false);
 assert.equal(core.offerFamilyCandidate('Air Cooler Mach1 Artic, Argb, Amd e Intel, 120mm, Preto - A40',target,'Mach1'),false);
 assert.equal(core.offerCandidate('Air Cooler Rise Mode Storm 8 ARGB 120mm Preto',target,''),true);
});
