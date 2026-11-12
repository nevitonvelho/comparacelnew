/* global chrome */
const $ = selector => document.querySelector(selector);
const core = globalThis.comparacelDiscovery;
const storageKey = 'comparacel:discovery';
const origins = ['https://*.kabum.com.br/*','https://kabum.com.br/*','https://*.shopee.com.br/*','https://shopee.com.br/*','https://*.amazon.com.br/*','https://*.mercadolivre.com.br/*','https://magazinevoce.com.br/*','https://www.magazinevoce.com.br/*','https://magazineluiza.com.br/*','https://www.magazineluiza.com.br/*'];
let marketplaces=['mercado-livre','amazon'];
function selectedMarketplace(){return $('#marketplace-scope')?.value||'all';}
function priceOnlyMarketplace(){return selectedMarketplace()==='kabum';}
function maintenanceMode(){return ['maintenance','prices'].includes(queueScope());}
function selectedLink(link){return selectedMarketplace()==='all'||marketplaces.includes(link.marketplace);}
function queueKey(scope=queueScope(),selection=selectedMarketplace()){return `${selection}:${scope}`;}
function missingStoresFor(product){return queueScope()==='prices'||priceOnlyMarketplace()?[]:core.missingAffiliateStores(product,marketplaces);}
function executionStores(){return selectedMarketplace()==='all'?'modo geral':marketplaces.map(storeName).join(', ');}
function archiveQueue(){state.generalQueues ||= {};if(state.generalBatch)state.generalQueues[queueKey(state.generalBatch.scope||'single')]=state.generalBatch;}
function restoreQueue(){state.generalBatch=state.generalQueues?.[queueKey()]||(selectedMarketplace()==='all'?state.generalQueues?.[queueScope()]:null)||null;}
function setMarketplace(selection){
 if(!['all','amazon','magalu','mercado-livre','shopee','kabum'].includes(selection))selection='all';
 state.marketplaceSelection=selection;marketplaces=selection==='all'?['mercado-livre','amazon']:[selection];
 $('#marketplace-scope').value=selection;
 for(const option of $('#queue-scope').options)option.disabled=priceOnlyMarketplace()&&option.value!=='prices';
 if(priceOnlyMarketplace())$('#queue-scope').value='prices';
}
function selectedOrigins(){
 if(selectedMarketplace()==='all')return origins;
 const hosts={amazon:['amazon.com.br','*.amazon.com.br'],magalu:['magazinevoce.com.br','www.magazinevoce.com.br','magazineluiza.com.br','www.magazineluiza.com.br'],'mercado-livre':['mercadolivre.com.br','*.mercadolivre.com.br','meli.la'],shopee:['shopee.com.br','*.shopee.com.br'],kabum:['kabum.com.br','*.kabum.com.br']};
 return (hosts[selectedMarketplace()]||[]).map(host=>`https://${host}/*`);
}
const perStoreLimit=2;
const automaticStoreLimit=1;
let persistedGroups;
let config, state = { groups:[], targetKey:'', candidates:[], searched:[], tabId:null, phase:null, searchStats:{} }, running = false, paused = false, lastWriteAt = 0;
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
const manualMatches = candidate => Boolean(candidate.capture && candidate.manualVerifiedUrl===candidate.capture.productUrl);
const conditionConfirmed = candidate => candidate.condition==='new' || (candidate.condition==='unknown' && manualMatches(candidate) && candidate.manualNew===true);
const domesticConfirmed = candidate => candidate.shippingOrigin==='domestic' || (candidate.shippingOrigin==='unknown' && manualMatches(candidate) && candidate.manualDomestic===true);
const isReady = candidate => candidate.capture && manualMatches(candidate) && candidate.manualMatch===true && conditionConfirmed(candidate) && domesticConfirmed(candidate) && candidate.shippingVerifiedUrl===candidate.capture.productUrl && core.affiliate(candidate.marketplace,candidate.affiliateUrl,candidate.capture.externalId);
const storeName = marketplace => ({magalu:'Magazine Luiza',amazon:'Amazon','mercado-livre':'Mercado Livre',kabum:'KaBuM',shopee:'Shopee'})[marketplace]||'Loja não reconhecida';
const selectionCount = marketplace => state.candidates.filter(candidate=>candidate.marketplace===marketplace && candidate.selected && !candidate.imported).length;
const candidateKey = candidate => `${candidate.marketplace}:${candidate.capture?.externalId || core.identity(candidate.marketplace,candidate.url) || candidate.url.split('#')[0]}`;
function repairSelection() {
 const unique=new Map();let duplicates=0,deselected=0;
 for(const candidate of state.candidates){
  const key=candidateKey(candidate),previous=unique.get(key);
  if(!previous){unique.set(key,candidate);continue;}
  duplicates++;
  const score=item=>item.imported?4:isReady(item)?3:item.capture?2:1;
  const winner=score(candidate)>score(previous)?candidate:previous;
  if(Number.isFinite(candidate.sales))winner.sales=Math.max(Number(previous.sales)||0,candidate.sales);
  if(Number.isFinite(candidate.price)&&candidate.price>0)winner.price=candidate.price;
  winner.selected=!winner.imported && Boolean(previous.selected || candidate.selected);unique.set(key,winner);
 }
 const slots=new Map();
 state.candidates=[...unique.values()].filter(candidate=>{
  if(!marketplaces.includes(candidate.marketplace))return false;
  const count=slots.get(candidate.marketplace) || 0;
  if(count>=(state.generalRun?16:perStoreLimit)){if(candidate.selected)deselected++;return false;}
  slots.set(candidate.marketplace,count+1);return true;
 });
 const counts=new Map();
 for(const candidate of state.candidates){
  if(candidate.imported){candidate.selected=false;continue;}
  if(!candidate.selected)continue;
  const count=counts.get(candidate.marketplace) || 0;
  if(count>=perStoreLimit){candidate.selected=false;deselected++;}else counts.set(candidate.marketplace,count+1);
 }
 return {duplicates,deselected};
}
function selectionNotice(repair){return repair.duplicates || repair.deselected?`Seleção ajustada: ${repair.duplicates} duplicados removidos e ${repair.deselected} seleções excedentes desmarcadas. Mantidos até 2 anúncios por loja.`:'';}
function validationError(text){const error=new Error(text);error.validation=true;return error;}
const groupKey = item => item.id;
const target = () => state.groups.find(item=>groupKey(item) === state.targetKey);
const message = value => { state.progressMessage=value;$('#status').textContent = value; };
const busy = error => /tabs cannot be edited right now|user may be dragging a tab/i.test(error.message || '');
async function editTab(fn) {
 for (let n=0;;n++) {
  try { return await fn(); } catch(error) {
   if (!busy(error) || n>=5) throw error;
   message('O Chrome está ocupado com as abas. Tentando novamente…');
   await sleep(Math.min(500*2**n,4000));
  }
 }
}
async function api(method,path,body,timeoutMs=70000) {
 const response = await fetch(config.site+path,{method,headers:{Authorization:`Bearer ${config.key}`,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
 const data = await response.json();
 if (!response.ok) { const error=new Error(data.error || `Falha HTTP ${response.status}`); error.status=response.status; throw error; }
 return data;
}
async function queue() {
 const maintenance=maintenanceMode();
 let data;
 for(let attempt=0;attempt<2;attempt++){
  try{data=await api('GET',maintenance?'/api/extension/import?maintenance=1':'/api/extension/import?discovery=1',undefined,25000);break;}
  catch(error){if(attempt||[401,403].includes(error.status))throw error;message('Repetindo leitura do catálogo…');await sleep(1500);}
 }
 if(!Array.isArray(data?.products))throw new Error('Não foi possível carregar os produtos. Use Carregar meus produtos para tentar novamente.');
 return data.products.filter(product=>maintenance||product.maintenanceEligible!==false).map(queueProduct);
}
function queueProduct(product){return {...product,product_name:product.name,platform:product.category,links:product.offers.map(offer=>{let host='';try{host=new URL(offer.url).hostname;}catch{/* Preserve malformed links for review. */}const marketplace=/kabum/i.test(offer.storeId || '') || /(^|\.)kabum\.com\.br$/.test(host)?'kabum':/^(?:www\.)?(?:magazinevoce|magazineluiza)\.com\.br$/.test(host)?'magalu':/amazon|amzn\.to/.test(host)?'amazon':/shopee|shope\.ee|shp\.ee/.test(host)?'shopee':/mercadolivre|meli\.la/.test(host)?'mercado-livre':'unknown';return {id:offer.id,storeId:offer.storeId,available:offer.available!==false,marketplace,external_id:core.identity(marketplace,offer.url) || (marketplace==='mercado-livre' && !String(offer.externalId || '').startsWith('item-') ? 'catalog:' : '')+String(offer.externalId || '').replace(/^item-/,''),product_url:offer.url};})};}
async function refreshMaintenanceProduct(key){
 const response=await api('GET','/api/extension/import?maintenanceProduct='+encodeURIComponent(key));
 const product=state.groups.find(item=>item.id===key);
 if(product&&response.product){product.links=queueProduct(response.product).links;product.isActive=response.product.isActive;persistedGroups=undefined;}
}
function rememberProduct() {
 if(state.generalRun)return;
 if(!state.targetKey)return;
  state.drafts ||= {};state.drafts[`${selectedMarketplace()}:${state.targetKey}`]={candidates:state.candidates,searched:state.searched,searchStats:state.searchStats};
}
function chooseProduct(key) {
 rememberProduct();state.targetKey=key;
 const draft=state.drafts?.[`${selectedMarketplace()}:${key}`]||(selectedMarketplace()==='all'?state.drafts?.[key]:null);state.candidates=draft?.candidates || [];state.searched=draft?.searched || [];state.searchStats=draft?.searchStats || {};state.diagnostic=null;
}
function reconcileCatalog(items) {
 rememberProduct();
 const activeIds=new Set(items.map(item=>item.id));
 const removedTarget=Boolean(state.targetKey && !activeIds.has(state.targetKey));
 state.groups=items;
 if(removedTarget){state.targetKey='';state.candidates=[];state.searched=[];state.searchStats={};state.diagnostic=null;state.phase=null;}
 for(const id of Object.keys(state.drafts || {}))if(!activeIds.has(id.includes(':')?id.slice(id.indexOf(':')+1):id))delete state.drafts[id];
 if(state.batch){
  const completed=state.batch.ids.slice(0,state.batch.cursor).filter(id=>activeIds.has(id));
  state.batch.ids=[...completed,...state.batch.ids.slice(state.batch.cursor).filter(id=>activeIds.has(id))];state.batch.cursor=completed.length;
  if(!state.batch.ids.length)state.batch=null;
 }
 return removedTarget;
}
function searchOutcome(batch,product,finished=false){
 const missing=queueScope()==='prices'?marketplaces.filter(store=>!product.links.some(link=>link.marketplace===store&&link.available!==false&&link.verified!==false)):core.missingAffiliateStores(product,marketplaces);
 return {id:product.id,name:product.product_name||product.name,stores:marketplaces.map(store=>{
  const job=batch.jobs?.[`${product.id}:${store}`];
  const found=!missing.includes(store);
  return {store,label:storeName(store),status:found?'found':finished?'missing':job?'searching':'waiting',message:job?.message||batch.pending?.[`${product.id}:${store}`]||''};
 })};
}
function searchResults(batch){
 if(!batch)return {current:null,recent:[],found:0,missing:0};
 const completed=Object.entries(batch.completion||{}).filter(([,value])=>value.checkedAt).sort((a,b)=>b[1].checkedAt.localeCompare(a[1].checkedAt));
 const products=new Map(state.groups.map(product=>[product.id,product]));
 const outcomes=completed.map(([id])=>products.get(id)).filter(Boolean).map(product=>searchOutcome(batch,product,true));
 const active=products.get(batch.current||state.targetKey);
 return {current:active?searchOutcome(batch,active,Boolean(batch.completion?.[active.id]?.checkedAt)&&batch.current!==active.id):null,recent:outcomes.slice(0,20),found:outcomes.filter(item=>item.stores.some(store=>store.status==='found')).length,missing:outcomes.filter(item=>item.stores.every(store=>store.status==='missing')).length};
}
async function save() {
 if(!state.generalRun&&chrome.storage.local.get){
  const saved=(await chrome.storage.local.get(['comparacel:automation-progress']))['comparacel:automation-progress'];
  if(saved?.status==='running'&&saved.automationTabId!==state.automationTabId&&Date.now()-Number(saved.updatedAt)<120000)return;
 }
 state.queueScope=queueScope();rememberProduct();const batch=state.generalBatch;
 const progress=batch?{site:config.site,marketplace:selectedMarketplace(),stores:marketplaces,total:batch.ids.length,processed:batch.cursor,updated:batch.updated||0,affiliates:batch.affiliateGenerated||0,results:searchResults(batch),product:target()?.product_name||'',message:state.progressMessage||'',automationTabId:state.automationTabId,updatedAt:Date.now(),status:state.generalRun?'running':batch.cursor>=batch.ids.length?'complete':'paused'}:null;
 const {groups,...checkpoint}=state;
 const catalogChanged=persistedGroups!==groups||!state.generalRun;
 await chrome.storage.local.set({[storageKey]:{...checkpoint,site:config.site},...(catalogChanged?{[storageKey+':catalog']:{site:config.site,groups}}:{}),'comparacel:automation-progress':progress});
 if(catalogChanged)persistedGroups=groups;
}
const mustStopAutomation = error => [401,403].includes(error.status)||['SHOPEE_LOGIN_REQUIRED','SHOPEE_PORTAL_CHANGED'].includes(error.code);
const storeGate = error => /captcha|conclua a verifica|conclua.*login|fa[cç]a.*login|sign.?in|access denied|sitestripe|tag exigida|entre na amazon|conta de afiliado|não consegui obter (?:o )?(?:afiliado|link completo)|verifica[cç][aã]o ou login/i.test(error.message||'');
// Marketplaces block accounts that load product pages back to back.
const PAGE_INTERVAL=[6000,14000],lastPageAt={};
function pageStore(url){try{const host=new URL(url).hostname;return /amazon|amzn/.test(host)?'amazon':/shopee/.test(host)?'shopee':/magazine/.test(host)?'magalu':/mercadolivre|meli\.la/.test(host)?'mercado-livre':host;}catch{return 'other';}}
async function paceStore(url){
 if(!state.generalRun)return;
 const store=pageStore(url),[min,max]=PAGE_INTERVAL;
 const until=(lastPageAt[store]||0)+min+Math.random()*(max-min);
 while(Date.now()<until){if(paused)throw new Error('Operação pausada.');await sleep(Math.min(500,until-Date.now()));}
 lastPageAt[store]=Date.now();
}
function queueScope(){return $('#queue-scope')?.value||'single';}
function eligibleQueue(){
 const filter=core.normalize($('#filter').value);
 const products=state.groups.filter(item=>!filter||core.normalize(`${item.product_name} ${item.platform}`).includes(filter));
 return queueScope()==='prices'?products.filter(item=>item.links.some(selectedLink)):maintenanceMode()?products:queueScope()==='single'?core.singleLinkProducts(products).filter(item=>missingStoresFor(item).length):products.filter(item=>missingStoresFor(item).length);
}
function storeJob(productId,marketplace,status,details={}){
 const batch=state.generalBatch;if(!batch)return;
 batch.jobs ||= {};batch.jobs[`${productId}:${marketplace}`]={...batch.jobs[`${productId}:${marketplace}`],...details,status,at:new Date().toISOString()};
}
function renderGroups() {
 const filter=core.normalize($('#filter').value);
 const select=$('#target'); select.replaceChildren();
 const prompt=document.createElement('option');prompt.value='';prompt.textContent='Escolha a ficha cadastrada';select.append(prompt);
 for (const item of state.groups) {
  if (filter && !core.normalize(`${item.product_name} ${item.platform}`).includes(filter) && groupKey(item)!==state.targetKey) continue;
  const option=document.createElement('option');option.value=groupKey(item);option.textContent=`${state.drafts?.[item.id]?.candidates?.some(c=>c.capture && !c.imported)?'Revisar · ':''}${item.product_name} · ${item.platform}`;select.append(option);
 }
 select.value=state.targetKey;
}
function render() {
 const item=target();
 $('#search-diagnostics').hidden=!state.diagnostic;
 $('#diagnostic-output').textContent=state.diagnostic?JSON.stringify(state.diagnostic,null,2):'';
 $('#target-info').textContent=item?`${item.product_name} · ${item.platform} · ${item.links.length} links cadastrados`:'';
 const eligible=eligibleQueue(),queuedIds=new Set(state.generalBatch?.ids||[]);
 $('#general-start').textContent=(state.generalBatch?.cursor<state.generalBatch?.ids.length?'Continuar':queueScope()==='prices'?'Atualizar links':maintenanceMode()?'Atualizar preços e completar links':'Buscar links faltantes')+' · '+executionStores();
 $('#marketplace-scope').disabled=running;
 $('#marketplace-summary').textContent=selectedMarketplace()==='all'?'Modo geral: mantém a manutenção de todas as lojas cadastradas.':`Somente ${executionStores()}. As outras lojas não serão abertas nem alteradas. O progresso fica salvo separadamente.`;
 $('#general-start').disabled=running || (!eligible.length && !state.generalBatch);
 $('#queue-scope').disabled=running;
 $('#queue-sync').disabled=running||!state.groups.length;
 $('#queue-summary').textContent=`${eligible.length} ${eligible.length===1?'produto elegível agora':'produtos elegíveis agora'} · ${state.groups.length} produtos carregados.${state.generalBatch?' Execução salva: '+state.generalBatch.ids.length+' entradas; '+eligible.filter(product=>!queuedIds.has(product.id)).length+' produtos ainda não incluídos.':''} ${queueScope()==='prices'?'Confere somente os links existentes da seleção, sem buscar novos anúncios.':maintenanceMode()?'Inclui desativados; confere os links da seleção e depois busca os faltantes.':'Os links existentes são preservados.'}`;
 $('#queue-preview').replaceChildren(...eligible.slice(0,20).map(product=>{const item=document.createElement('li');item.textContent=`${product.product_name}${maintenanceMode()?' · '+(product.isActive?'Ativo':'Desativado')+' · Conferir '+product.links.filter(selectedLink).length+' links':''} · Buscar: ${missingStoresFor(product).map(storeName).join(', ')}`;return item;}));
 const results=searchResults(state.generalBatch);
 globalThis.comparacelRenderSearchResults($('#store-progress'),results.current?[results.current]:[]);
 globalThis.comparacelRenderSearchResults($('#search-results'),results.recent);
 $('#pending-progress').textContent=state.generalBatch?`${results.found} produtos com link disponível · ${results.missing} produtos sem link na seleção`:'';
 $('#general-progress').textContent=state.generalBatch?`${state.generalBatch.cursor}/${state.generalBatch.ids.length} produtos processados · ${state.generalBatch.updated||0} ofertas publicadas/atualizadas · ${state.generalBatch.removed||0} links incompatíveis retirados · ${state.generalBatch.reactivated||0} produtos reativados · ${state.generalBatch.reused||0} coletas aproveitadas (${state.generalBatch.createdProducts||0} novos produtos publicados).`:'';
 $('#manual-batch-start').disabled=running || !state.groups.length || priceOnlyMarketplace();
 $('#batch-size').disabled=running;
 $('#batch-progress').textContent=state.batch?`${state.batch.cursor}/${state.batch.ids.length} produtos pesquisados. As buscas ficam salvas por produto; escolha a ficha para revisar e importar.`:'Pesquisa e afiliados em sequência. A importação acontece após sua conferência.';
 for(const id of ['load','search','target','filter']) $('#'+id).disabled=running || (id==='search' && (!item||priceOnlyMarketplace()));
 $('#pause').disabled=!running;
 $('#read-open-search').hidden=running || state.phase!=='search' || !state.tabId;
 $('#search').textContent=state.searched.length===marketplaces.length?'Buscar novamente na seleção':state.searched.length?'Continuar busca na seleção':'Buscar na seleção';
 $('#prepare').disabled=running || !state.candidates.some(c=>c.selected && !c.imported && !isReady(c));
 $('#import').disabled=running || !state.candidates.some(c=>c.selected && !c.imported && isReady(c));
 const selected=state.candidates.filter(c=>c.selected && !c.imported).length;
 const ready=state.candidates.filter(c=>c.selected && !c.imported && isReady(c)).length;
 $('#selection-summary').textContent=`${selected} selecionados · ${marketplaces.map(store=>storeName(store)+' '+selectionCount(store)+'/2').join(' · ')}`;
 $('#ready-summary').textContent=ready?`${ready} ${ready===1?'oferta pronta':'ofertas prontas'} para importar à ficha escolhida.`:'Selecione anúncios e obtenha os afiliados para continuar.';
 $('#results').replaceChildren();
 for(const marketplace of marketplaces) {
  const store=document.createElement('section');store.className='store-results';$('#results').append(store);
  const heading=document.createElement('h2');heading.textContent=`${storeName(marketplace)} — até 2 anúncios`;const count=document.createElement('span');count.className='store-selection-count';count.textContent=`${selectionCount(marketplace)}/2 selecionados`;heading.append(count);store.append(heading);
  const candidates=state.candidates.filter(c=>c.marketplace===marketplace);
  const stats=state.searchStats?.[marketplace];
  if(stats){const detail=document.createElement('p');detail.className='muted';detail.textContent=`${stats.total} anúncios lidos · ${stats.existing} já cadastrados · ${stats.different} de outro modelo/versão · ${stats.international} internacionais · ${stats.available} novos compatíveis`;store.append(detail);}
  if(!candidates.length) { const p=document.createElement('p');p.className='empty';p.textContent=state.searched.includes(marketplace)?(stats?.existing && !stats.available?'Os anúncios compatíveis encontrados já estão cadastrados neste produto.':stats?'Nenhum anúncio novo passou pela conferência. Veja os motivos acima.':'Nenhum anúncio novo foi exibido nesta busca. Faça uma nova busca para conferir os motivos.'):'Escolha um produto e busque para ver os anúncios desta loja.';store.append(p); }
  for(const candidate of candidates) {
   const row=document.createElement('div');row.className='offer';
   const check=document.createElement('input');check.type='checkbox';check.checked=Boolean(candidate.selected);check.disabled=running || Boolean(candidate.imported);check.setAttribute('aria-label',`Selecionar ${candidate.title}`);
   check.addEventListener('change',()=>{
    if(check.checked && selectionCount(candidate.marketplace)>=perStoreLimit){check.checked=false;message(`${storeName(candidate.marketplace)} já tem 2 anúncios selecionados. Desmarque um antes de escolher outro.`);return;}
    candidate.selected=check.checked;void save();render();
   });
   const content=document.createElement('div');const link=document.createElement('a');link.href=candidate.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent=candidate.title;content.append(link);
   const detail=document.createElement('p');detail.className='detail';detail.textContent=`${candidate.capture?.price || candidate.price ? `R$ ${Number(candidate.capture?.price || candidate.price).toLocaleString('pt-BR',{minimumFractionDigits:2})}`:'Preço não informado'} · ${candidate.sales===null?'Vendas não informadas':`${candidate.sales} vendas/compras exibidas na busca`}`;detail.textContent+=` · ${candidate.shippingOrigin==='unknown' && domesticConfirmed(candidate)?'Envio nacional confirmado por você':candidate.shippingOrigin==='domestic'?'Envio nacional confirmado':candidate.shipping==='domestic'?'Envio nacional indicado na busca':'Origem do envio a confirmar'}`;content.append(detail);
   const needsReview=Boolean(candidate.capture && (!candidate.manualMatch || !conditionConfirmed(candidate) || !domesticConfirmed(candidate)));
   const status=document.createElement('p');status.className=candidate.error?'error':needsReview?'needs-review':'ready';
   status.textContent=candidate.imported?'Importado':candidate.error || (candidate.capture?(needsReview?'A loja precisa da sua conferência. Abra o anúncio e confirme os dados abaixo antes de importar.':manualMatches(candidate)?'Conferência manual registrada. Revise o afiliado antes de importar.':'Produto novo e envio nacional conferidos. Revise o afiliado antes de importar.'):'Aguardando confirmação de produto novo e envio nacional.');content.append(status);
   if(candidate.capture && !candidate.imported) {
    if(!candidate.imported) {
     const review=document.createElement('fieldset');review.className='manual-review';
     const legend=document.createElement('legend');legend.textContent='Sua conferência do anúncio';review.append(legend);
     const help=document.createElement('p');help.textContent='Abra o produto no link acima. Marque apenas o que você verificou na loja.';review.append(help);
     for(const [field,labelText,attribute] of [
      ['manualMatch','Conferi: modelo, capacidade, cor e voltagem correspondem à ficha.','model'],
      ['manualNew','Conferi na loja: o produto é novo/lacrado.','new'],
      ['manualDomestic','Conferi na loja: o envio sai do Brasil.','domestic']
     ]) {
      if((field==='manualNew' && candidate.condition!=='unknown') || (field==='manualDomestic' && candidate.shippingOrigin!=='unknown'))continue;
      const label=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.setAttribute('data-confirm',attribute);input.disabled=running;input.checked=Boolean(manualMatches(candidate) && candidate[field]);
      input.addEventListener('change',()=>{candidate[field]=input.checked;candidate.manualVerifiedUrl=candidate.capture.productUrl;candidate.manualReviewedAt=new Date().toISOString();void save();render();});
      const text=document.createElement('span');text.textContent=labelText;label.append(input,text);review.append(label);
     }
     content.append(review);
    }
    const label=document.createElement('label');label.textContent='Link de afiliado gerado pela loja';
    const input=document.createElement('input');input.type='url';input.readOnly=true;input.value=candidate.affiliateUrl || '';label.append(input);content.append(label);
    if(!candidate.affiliateUrl) {const retry=document.createElement('button');retry.className='button secondary';retry.textContent='Tentar obter afiliado novamente';retry.disabled=running;retry.addEventListener('click',()=>void task('prepare',()=>prepareCandidate(candidate)));content.append(retry);}
   }
   if(!candidate.capture && candidate.error && !candidate.imported){const retry=document.createElement('button');retry.className='button secondary';retry.textContent='Conferir este anúncio novamente';retry.disabled=running;retry.addEventListener('click',()=>void task('prepare',()=>prepareCandidate(candidate)));content.append(retry);}
   row.append(check,content);store.append(row);
  }
 }
}
async function closeTab() {
 if(!state.tabId)return;
 await editTab(()=>chrome.tabs.remove(state.tabId)).catch(error=>{if(!/no tab with id|invalid tab id/i.test(error.message))throw error;});
 state.tabId=null;await save();
}
async function open(url,reuse=false,activate=false) {
 if(reuse && state.tabId){
  let tab;try{tab=await chrome.tabs.get(state.tabId);}catch{state.tabId=null;}
  if(tab?.url===url){if(activate)await editTab(()=>chrome.tabs.update(tab.id,{active:true}));return tab.id;}
 }
 await closeTab();
 await paceStore(url);
 const tab=await editTab(()=>chrome.tabs.create({url,active:activate}));state.tabId=tab.id;await save();return tab.id;
}
async function waitTab(id) {
 const deadline=Date.now()+35000;
 while(Date.now()<deadline) { if(paused)throw new Error('Operação pausada.');const tab=await chrome.tabs.get(id);if(tab.status==='complete')return tab;
  try{if(await execute(id,['discovery-reader.js'],'comparacelIsPageReady'))return tab;}catch{/* Navigation can briefly prevent injection. */}
  await sleep(500); }
 throw new Error('A página demorou para carregar. Tente novamente.');
}
// Try ready content immediately; wait five seconds only after failed reads.
async function readWithReload(id,read,label){
 let lastError;
 for(let attempt=1;attempt<=3;attempt++){
  if(paused)throw new Error('Operação pausada.');
  message(`${label} · tentativa ${attempt}/3…`);await save();
  try{return await read(attempt);}catch(error){lastError=error;if(paused||storeGate(error)||['STORE_SERVER_ERROR','AFFILIATE_UNAVAILABLE'].includes(error.code))throw error;}
  if(attempt<3){
   message(`${label}: aguardando 5 segundos antes de recarregar…`);await save();await sleep(5000);
   if(paused)throw new Error('Operação pausada.');
   await paceStore((await chrome.tabs.get(id)).url||'');await editTab(()=>chrome.tabs.reload(id));await waitTab(id);
  }
 }
 const error=new Error(`${label}: falhou após 3 tentativas. ${lastError?.message||''}`);
 if(/preço principal não está disponível|Título ou preço ainda não disponível|sem estoque/i.test(lastError?.message||''))error.code='CANDIDATE_UNAVAILABLE';
 throw error;
}
async function boundedScript(operation,timeoutMs,label){
 let timer;
 try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>{const error=new Error(`${label}: a loja não respondeu no prazo. Continuando a fila.`);error.code='SCRIPT_TIMEOUT';reject(error);},timeoutMs);})]);}
 finally{clearTimeout(timer);}
}
async function execute(id,files,action,args=[],world='ISOLATED') {
 await boundedScript(()=>chrome.scripting.executeScript({target:{tabId:id},files,world}),15000,'Carregando leitor');
 const [{result}]=await boundedScript(()=>chrome.scripting.executeScript({target:{tabId:id},world,func:async(action,args)=>{try{return {data:await globalThis[action](...args)};}catch(error){return {error:error.message,code:error.code,diagnostics:globalThis.comparacelSearchDiagnostics || null};}},args:[action,args]}),/AffiliateLink/.test(action)?75000:30000,'Lendo dados da loja');
 if(result?.error){const error=new Error(result.error);error.diagnostics=result.diagnostics;error.code=result.code;throw error;}
 if(!result || !Object.hasOwn(result,'data'))throw new Error('A loja não retornou os dados esperados.');
 return result.data;
}
async function task(phase,fn) {
 if(running)return;
 if(!config.key || !config.site){message('Configure o token no popup da extensão.');return;}
 try {
  if(!await chrome.permissions.request({origins:[...selectedOrigins(),`${new URL(config.site).origin}/*`]}))throw new Error('Permita acesso à API e às lojas do catálogo.');
  await navigator.locks.request('comparacel-price-batch',{ifAvailable:true},async lock=>{
   if(!lock){message('Já existe uma busca de ofertas aberta em outra tela.');return;}
   running=true;paused=false;state.phase=phase;render();
   try {
    if(['search','discovery-batch','prepare','import','general-batch'].includes(phase)) {
     const removedTarget=reconcileCatalog(await queue());renderGroups();
     if(!['discovery-batch','general-batch'].includes(phase) && (removedTarget || !target()))throw validationError('Esta ficha está fora do catálogo publicado. Carregue os produtos e escolha uma ficha ativa.');
    }
    await fn();if(!paused)state.phase=null;
   }
   catch(error) {
    if(error.validation){paused=false;state.phase=null;message(error.message);}
    else {
     paused=true;
     message(error.code==='STORE_SERVER_ERROR'?`${error.message} Tente buscar novamente mais tarde ou abra a busca na loja e clique em “Ler busca já aberta”. As ofertas cadastradas foram preservadas.`:`${error.message} A operação foi pausada. Resolva na aba da loja e use a mesma ação para continuar.`);
     if(state.tabId)await editTab(()=>chrome.tabs.update(state.tabId,{active:true})).catch(()=>{});
    }
   }
   finally {running=false;await save();render();}
  });
 }catch(error){message(error.message);}
}
function isKnown(group,marketplace,id) {
 if(!id)return false;
 return group.links.some(link=>link.marketplace===marketplace && (link.external_id===id || core.identity(marketplace,link.product_url)===id));
}
async function readSearch(id,marketplace) {
 for(let attempt=0;;attempt++) {
  if(paused)throw new Error('Operação pausada.');
  try{if(marketplace==='shopee')return await execute(id,['shopee-portal.js'],'comparacelShopeeSearch',[core.searchTerms(target(),'shopee')],'MAIN');return await execute(id,['discovery-core.js','discovery-reader.js'],'comparacelReadSearch',[marketplace]);}
  catch(error){
   if(error.diagnostics){state.diagnostic=error.diagnostics;await save();render();}
   if(attempt>=7 || !/Não foi possível ler resultados/.test(error.message))throw error;
   message('Aguardando os anúncios da loja terminarem de carregar…');
   await sleep(Math.min(1000*(attempt+1),3000));
  }
 }
}
async function storeSearchResults(marketplace,results) {
 const item=target();
 if(state.generalRun)state.candidates=state.candidates.filter(candidate=>candidate.marketplace!==marketplace||candidate.imported);
 const stats={total:0,existing:0,different:0,international:0,available:0};
 const eligible=(state.generalRun?core.discoveryCandidates(results,item):core.recommend(results)).filter(candidate=>{
  stats.total++;
  if(candidate.condition==='used'||core.listingCondition(candidate.title)==='used')return false;
  if(candidate.shipping==='international'){stats.international++;return false;}
  if(!(state.generalRun?core.offerFamilyCandidate(candidate.title,item):core.matches(candidate.title,item))){stats.different++;if(!state.generalRun)return false;}
  if(!state.generalRun && isKnown(item,marketplace,core.identity(marketplace,candidate.url))){stats.existing++;return false;}
  stats.available++;return true;
 });
 state.searchStats ||= {};state.searchStats[marketplace]=stats;
 const ranked=eligible.slice(0,state.generalRun?16:perStoreLimit);
 state.candidates.push(...ranked.map((candidate,index)=>({...candidate,selected:index<perStoreLimit,affiliateUrl:'',capture:null,error:'',imported:false})));
 repairSelection();state.searched=[...new Set([...state.searched,marketplace])];state.diagnostic=null;await save();render();await closeTab();
}
async function search(stores=marketplaces) {
 if(priceOnlyMarketplace())throw validationError('Esta loja permite somente atualizar os anúncios cadastrados.');
 const item=target();if(!item)return;
 for(const marketplace of stores.filter(store=>marketplaces.includes(store))) {
  if(paused)break;
  if(state.searched.includes(marketplace))continue;
    message(`Buscando ${item.product_name} na ${marketplace==='magalu'?'Magazine Luiza':marketplace==='amazon'?'Amazon':'Mercado Livre'}…`);
  try{
  const url=core.searchUrl(item,marketplace);
  let id=await open(url,true,true);await waitTab(id);
  let results;
  try {results=await readSearch(id,marketplace);}
  catch(error){
   if(marketplace!=='magalu' || storeGate(error) || (error.code!=='STORE_SERVER_ERROR'&&!/Não foi possível ler resultados/.test(error.message)))throw error;
   message('A vitrine Magalu falhou. Buscando o mesmo título completo no site oficial…');
   id=await open(core.searchUrl(item,marketplace,true),true,true);await waitTab(id);
   results=await readSearch(id,marketplace);
  }
  if(marketplace==='magalu'&&!results.length){
   const retryUrls=[core.searchUrl(item,marketplace,true),core.searchUrl(item,marketplace,true,true)];
   const visited=new Set([url]);
   for(const retryUrl of retryUrls){
    if(results.length||paused)break;
    if(visited.has(retryUrl))continue;visited.add(retryUrl);
    message('A Magalu não retornou anúncios. Tentando a busca no site oficial com menos detalhes…');
    id=await open(retryUrl,true,true);await waitTab(id);results=await readSearch(id,marketplace);
   }
  }
  await storeSearchResults(marketplace,results);
  if(state.generalRun)storeJob(item.id,marketplace,state.searchStats[marketplace].available?'results':'not_found',{read:results.length,compatible:state.searchStats[marketplace].available});
  }catch(error){
   if(!state.generalRun||paused)throw error;
   recordGeneralIssue(item.id,marketplace,error.message,true);noteStoreGate(marketplace,error);storeJob(item.id,marketplace,storeGate(error)?'waiting_user':'error',{message:error.message});
   if(mustStopAutomation(error))throw error;
   state.searched.push(marketplace);await closeTab().catch(()=>{});await save();
  }
 }
 if(!paused && state.generalRun)message('Busca automática desta ficha concluída. Continuando a conferência e publicação…');
 if(!paused && !state.generalRun)message(state.candidates.length?'Busca concluída. Confira os candidatos e selecione até 2 de cada loja para conferir os produtos e obter os afiliados.':'A busca não trouxe novos anúncios compatíveis. Confira abaixo os resultados lidos e os motivos dos descartes em cada loja.');
}
async function prepareCandidate(candidate) {
 if(!marketplaces.includes(candidate.marketplace))throw validationError('Este anúncio pertence a outra loja. Selecione o marketplace correspondente.');
 const item=target();candidate.error='';candidate.reuseCapture=false;
 const productUrl=candidate.marketplace==='shopee'?candidate.portalUrl:candidate.capture?.productUrl || candidate.url;
 if(!productUrl)throw validationError('O candidato Shopee não possui os detalhes do portal. Execute a busca novamente.');
 candidate.capture=null;candidate.affiliateUrl='';candidate.condition='unknown';candidate.shippingOrigin='unknown';candidate.shippingVerifiedUrl=null;candidate.manualMatch=false;candidate.manualNew=false;candidate.manualDomestic=false;candidate.manualVerifiedUrl=null;candidate.manualReviewedAt=null;
 message(`Conferindo ${candidate.title} e obtendo afiliado…`);
 let id=await open(productUrl,true,true);await waitTab(id);
 if(state.generalRun){
  const title=await execute(id,['discovery-reader.js'],'comparacelReadProductTitle');
  if(title&&!core.offerFamilyCandidate(title,item)){candidate.reuseCapture=true;}
 }
 const collectCurrent=async()=>{
  if(candidate.marketplace==='shopee')return execute(id,['shopee-portal.js'],'comparacelShopeeCollect',[],'MAIN');
  try{return await execute(id,['collect.js'],'collectProduct');}
  catch(error){
   if(candidate.marketplace!=='amazon'||!/preço principal não está disponível/.test(error.message))throw error;
   if(state.generalRun){storeJob(item.id,candidate.marketplace,'buying_options',{message:'Abrindo as opções de compra da Amazon para confirmar o preço de uma oferta nova.'});await save();}
   await execute(id,['collect.js'],'prepareProductCollection');
   return execute(id,['collect.js'],'collectProduct');
  }
 };
 const readCapture=()=>readWithReload(id,async()=>{const value=await collectCurrent();if(!value?.name||!Number.isFinite(value.price)||value.price<=0)throw new Error('Título ou preço ainda não disponível.');return value;},'Lendo produto');
 let raw;
 try{raw=await readCapture();}catch(error){const fallback=core.magaluProductUrl(productUrl);if(candidate.marketplace!=='magalu'||error.code!=='STORE_SERVER_ERROR'||!fallback||fallback===productUrl)throw error;id=await open(fallback,true,true);await waitTab(id);raw=await readCapture();}
 if(state.generalRun)storeJob(item.id,candidate.marketplace,'price_collected',{title:raw.name,price:raw.price,brand:raw.brand});
 const capture={...raw,raw,productUrl:raw.pageUrl,productName:raw.name,marketplace:raw.source==='magalu'?'magalu':raw.source==='amazon'?'amazon':raw.source==='shopee'?'shopee':'mercado-livre',externalId:core.identity(candidate.marketplace,raw.pageUrl)};
 if(!capture.externalId)throw validationError('O anúncio não tem um identificador válido. Abra a oferta individual na loja.');
 const expected=core.identity(candidate.marketplace,candidate.url);
 if(capture.marketplace!==candidate.marketplace || (expected && capture.externalId!==expected)) {candidate.error='A loja abriu outro anúncio. Candidato recusado.';candidate.selected=false;await save();await closeTab();return;}
 if(!(state.generalRun?core.offerFamilyCandidate(capture.productName,item,capture.brand):core.matches(capture.productName,item))){if(state.generalRun)candidate.reuseCapture=true;else{candidate.error='A versão ou o título não corresponde à ficha. Candidato recusado.';candidate.selected=false;await save();await closeTab();return;}}
 if((!state.generalRun && isKnown(item,candidate.marketplace,capture.externalId)) || state.candidates.some(other=>other!==candidate && other.capture?.marketplace===capture.marketplace && other.capture?.externalId===capture.externalId)) {candidate.error='Este anúncio já está cadastrado ou foi encontrado em outro resultado.';candidate.selected=false;await save();await closeTab();return;}
 const condition=await (candidate.marketplace==='shopee'?execute(id,['shopee-portal.js'],'comparacelShopeeCondition',[],'MAIN'):execute(id,['discovery-core.js','discovery-reader.js'],'comparacelReadCondition'));
 candidate.condition=condition==='new'?'new':condition==='used'?'used':'unknown';
 if(candidate.condition==='used'){candidate.error='Produto usado: recusado.';candidate.selected=false;await save();await closeTab();return;}
 if(state.generalRun && candidate.condition!=='new'){candidate.error='A loja não comprovou que o produto é novo. Anúncio ignorado automaticamente.';candidate.selected=false;await save();await closeTab();return;}
 const shipping=await (candidate.marketplace==='shopee'?execute(id,['shopee-portal.js'],'comparacelShopeeShipping',[],'MAIN'):execute(id,['discovery-core.js','discovery-reader.js'],'comparacelReadShippingOrigin'));
 candidate.shippingOrigin=shipping==='domestic'?'domestic':shipping==='international'?'international':'unknown';
 if(candidate.shippingOrigin==='international'){candidate.error='Envio internacional: anúncio recusado.';candidate.selected=false;await save();await closeTab();return;}
 candidate.shippingVerifiedUrl=capture.productUrl;
 if(!Number.isFinite(capture.price) || capture.price<=0){candidate.error='Preço não disponível. Candidato recusado.';candidate.selected=false;await save();await closeTab();return;}
 candidate.capture=capture;
 if(state.generalRun&&!candidate.reuseCapture){
  storeJob(item.id,candidate.marketplace,'analysing',{title:raw.name,price:raw.price,brand:raw.brand});await save();
  const verified=await api('POST','/api/extension/import',{mode:'verify-offer',productId:item.id,capture:raw,...(maintenanceMode()?{maintenance:true,runId:state.generalBatch.runId}:{})});
  candidate.identityVerified=verified.verified;candidate.identityDecision=verified.decision;candidate.matchScore=verified.score;

  if(!verified.verified)candidate.reuseCapture=true;
 }
 await save();
 try {
  if(state.generalRun){storeJob(item.id,candidate.marketplace,'affiliate',{price:capture.price,score:candidate.matchScore});await save();}
  const value=await readWithReload(id,async(attempt)=>{
   if(attempt>1){
   const fresh=await collectCurrent();
   if(fresh.source!==raw.source||core.identity(candidate.marketplace,fresh.pageUrl)!==capture.externalId)throw new Error('A página recarregada mudou de anúncio.');
   if(!Number.isFinite(fresh.price)||fresh.price<=0)throw new Error('Preço não disponível após recarregar.');
   const freshCondition=await (candidate.marketplace==='shopee'?execute(id,['shopee-portal.js'],'comparacelShopeeCondition',[],'MAIN'):execute(id,['discovery-core.js','discovery-reader.js'],'comparacelReadCondition'));
   candidate.condition=freshCondition;
   if(freshCondition==='used'||(state.generalRun&&freshCondition!=='new'))throw validationError('Após recarregar, a condição de produto novo não foi comprovada. Anúncio recusado.');
   raw=fresh;Object.assign(capture,fresh,{raw:fresh,productUrl:fresh.pageUrl,productName:fresh.name});
   }
   const url=candidate.marketplace==='shopee'?await execute(id,['shopee-portal.js'],'comparacelShopeeAffiliate',[capture.productUrl],'MAIN'):candidate.marketplace==='magalu'?core.magaluAffiliate(capture.productUrl):await execute(id,['discovery-core.js',candidate.marketplace==='amazon'?'amazon-affiliate.js':'affiliate.js'],candidate.marketplace==='amazon'?'comprarJogoGetAmazonAffiliateLink':'comprarJogoGetAffiliateLink',[capture.productUrl],'MAIN');
   if(!core.affiliate(candidate.marketplace,url,capture.externalId))throw new Error('O painel retornou um link de afiliado inválido.');return url;},'Obtendo link de afiliado');
  const finalCapture=await collectCurrent();
  if(finalCapture.source!==raw.source||core.identity(candidate.marketplace,finalCapture.pageUrl)!==capture.externalId)throw validationError('O anúncio mudou durante a cópia do afiliado. Nenhuma oferta foi salva.');
  if(candidate.marketplace==='magalu'&&new URL(finalCapture.pageUrl).searchParams.get('seller_id')!==new URL(capture.productUrl).searchParams.get('seller_id'))throw validationError('O vendedor Magalu mudou durante a cópia. Confira a oferta antes de salvar.');
  if(!(Number.isFinite(finalCapture.price)&&finalCapture.price>0))throw validationError('O preço deixou de estar disponível durante a cópia do afiliado.');
  if(candidate.reuseCapture?core.normalize(finalCapture.name)!==core.normalize(raw.name):!(state.generalRun?core.offerFamilyCandidate(finalCapture.name,item,finalCapture.brand):core.offerCandidate(finalCapture.name,item,finalCapture.brand)))throw validationError('O título ou a marca mudou durante a cópia do afiliado.');
  const finalCondition=await (candidate.marketplace==='shopee'?execute(id,['shopee-portal.js'],'comparacelShopeeCondition',[],'MAIN'):execute(id,['discovery-core.js','discovery-reader.js'],'comparacelReadCondition'));
  if(finalCondition==='used'||(state.generalRun&&finalCondition!=='new'))throw validationError('Não foi possível confirmar a condição de novo após copiar o afiliado.');
  Object.assign(capture,finalCapture,{raw:finalCapture,productUrl:finalCapture.pageUrl,productName:finalCapture.name});
  candidate.condition=finalCondition;
  candidate.affiliateUrl=value;candidate.error='';
  if(state.generalRun)storeJob(item.id,candidate.marketplace,'affiliate_verified',{price:capture.price});
  if(state.generalRun)state.generalBatch.affiliateGenerated=(state.generalBatch.affiliateGenerated||0)+1;

  await save();render();if(!state.generalRun)await closeTab();
 }catch(error){candidate.error=error.message;error.keepTabOpen=error.code!=='AFFILIATE_UNAVAILABLE';await save();throw error;}
}
async function prepare() {
 const repaired=repairSelection();if(repaired.duplicates || repaired.deselected){await save();render();message(selectionNotice(repaired));}
 for(const candidate of state.candidates) {
  if(paused)break;
  if(!candidate.selected || candidate.imported || isReady(candidate))continue;
  await prepareCandidate(candidate);
 }
 if(!paused)message('Leitura concluída. Confira os afiliados e confirme manualmente os dados que a loja não informou antes de importar.');
}
async function importOffers() {
 const repaired=repairSelection();if(repaired.duplicates || repaired.deselected){await save();render();}
 const item=target();
 const selected=state.candidates.filter(c=>c.selected && !c.imported && isReady(c));
 if(!selected.length)throw validationError('Selecione ofertas com produto novo, envio nacional e afiliado conferidos antes de importar.');
 const current=(await queue()).flatMap(product=>product.links);
 for(const candidate of selected) {
  if(paused)break;
  const capture=candidate.capture;
  if(current.some(link=>link.marketplace===capture.marketplace && (link.external_id===capture.externalId || core.identity(link.marketplace,link.product_url)===capture.externalId))) {candidate.error='Anúncio já cadastrado. Importação ignorada.';candidate.selected=false;await save();render();continue;}
  if(Date.now()-new Date(capture.capturedAt).getTime()>3600000)throw validationError('A conferência tem mais de uma hora. Faça uma nova busca para atualizar preços e links.');
  message(`Importando ${candidate.title}…`);
  await sleep(Math.max(0,lastWriteAt+4100-Date.now()));if(paused)break;lastWriteAt=Date.now();
  const result=await api('POST','/api/extension/import',{mode:'offer',productId:item.id,capture:capture.raw,affiliateUrl:candidate.affiliateUrl});
  candidate.imported=true;candidate.error='';candidate.selected=false;candidate.importStatus=result.message || '';item.links.push({marketplace:capture.marketplace,external_id:capture.externalId,product_url:capture.productUrl});
  await save();render();
 }
 if(!paused)message('Importação concluída. As ofertas foram enviadas à ficha escolhida no Comparacel.');
}
$('#load').addEventListener('click',()=>void task('load',async()=>{
 const items=await queue();
 await closeTab();reconcileCatalog(items);chooseProduct('');state.batch=null;renderGroups();message(`${items.length} produtos carregados. Escolha um produto.`);
}));
$('#filter').addEventListener('input',renderGroups);
$('#target').addEventListener('change',()=>{chooseProduct($('#target').value);state.phase=null;void save();render();});
$('#search').addEventListener('click',()=>void task('search',async()=>{
 if(state.searched.length===marketplaces.length){await closeTab();state.candidates=[];state.searched=[];state.searchStats={};await save();render();}
 await search();
}));
$('#prepare').addEventListener('click',()=>void task('prepare',prepare));
$('#import').addEventListener('click',()=>void task('import',importOffers));
$('#pause').addEventListener('click',()=>{paused=true;message('Pausando após a operação atual. O progresso será preservado.');});
(async()=>{
 config=await chrome.storage.local.get(['site','key']);config.site=(config.site || 'https://comparacel.com.br').replace(/\/+$/,'');
 const restored=await chrome.storage.local.get([storageKey,storageKey+':catalog']);const saved=restored[storageKey],catalog=restored[storageKey+':catalog'];if(saved?.site===config.site){state={...saved,groups:saved.groups||(catalog?.site===config.site?catalog.groups:[])||[]};persistedGroups=state.groups;}
 if(['single','missing','maintenance','prices'].includes(state.queueScope))$('#queue-scope').value=state.queueScope;
 if(['single','missing','maintenance','prices'].includes(state.generalBatch?.scope))$('#queue-scope').value=state.generalBatch.scope;
 setMarketplace(state.marketplaceSelection||state.generalBatch?.marketplaceSelection||'all');
 if(state.generalBatch&&state.generalBatch.marketplaceSelection&&state.generalBatch.marketplaceSelection!==selectedMarketplace())restoreQueue();
 state.generalRun=false;const ownTab=await chrome.tabs.getCurrent?.();if(ownTab?.id)state.automationTabId=ownTab.id;
 let removedTarget=false;
 if(config.key){
  running=true;renderGroups();render();message('Atualizando catálogo e removendo fichas excluídas da fila…');
  try{removedTarget=reconcileCatalog(await queue());await save();}
  catch(error){state.groups=[];state.targetKey='';state.candidates=[];state.searched=[];state.searchStats={};throw error;}
  finally{running=false;renderGroups();render();}
 }
 const repaired=repairSelection();if(repaired.duplicates || repaired.deselected)await save();
 renderGroups();render();if(removedTarget){message('A ficha selecionada foi removida do catálogo. Lista e filas atualizadas; escolha um produto ativo.');return;}
 if(config.key)message(selectionNotice(repaired) || (state.candidates.length?'Busca recuperada. Continue a conferência ou a importação.':'Conectado. Carregue os produtos cadastrados para começar.'));
})().catch(error=>message(error.message));

async function readOpenSearch() {
 const marketplace=marketplaces.find(store=>!state.searched.includes(store));
 if(!marketplace || !state.tabId)throw new Error('Não há uma busca pausada para ler. Inicie uma nova busca.');
 const id=state.tabId;await editTab(()=>chrome.tabs.update(id,{active:true}));await waitTab(id);
 const results=await readSearch(id,marketplace);await storeSearchResults(marketplace,results);
 await search();
}
$('#read-open-search').addEventListener('click',()=>void task('search',readOpenSearch));

async function runDiscoveryBatch() {
 if(!state.batch || state.batch.cursor>=state.batch.ids.length) {
  const filter=core.normalize($('#filter').value);
  const ids=state.groups.filter(item=>item.links.length && item.links.every(link=>link.marketplace==='kabum') && (!filter || core.normalize(`${item.product_name} ${item.platform}`).includes(filter))).slice(0,Math.min(30,Math.max(1,Number($('#batch-size').value) || 10))).map(item=>item.id);
  if(!ids.length)throw validationError('Nenhum produto com somente KaBuM no filtro atual.');
  state.batch={ids,cursor:0};await save();
 }
 while(state.batch.cursor<state.batch.ids.length && !paused) {
  chooseProduct(state.batch.ids[state.batch.cursor]);renderGroups();render();await save();
  if(!target())throw validationError('Produto da fila não está mais no catálogo. Recarregue os produtos.');
  await search();
  for(const candidate of state.candidates) {
   if(paused)break;
   if(candidate.selected && !candidate.imported && !(candidate.capture && candidate.affiliateUrl))await prepareCandidate(candidate);
  }
  if(paused)break;
  state.batch.cursor++;await save();renderGroups();render();
 }
 if(!paused)message('Lote pesquisado. Escolha os produtos marcados “Revisar”, confira os anúncios e importe as ofertas. Nenhuma oferta foi publicada automaticamente.');
}
function recordGeneralIssue(productId,marketplace,error,retry=false){
 const batch=state.generalBatch;if(!batch)return;
 batch.issueCount=(batch.issueCount||0)+1;batch.issues ||= [];batch.pending ||= {};
 batch.pending[`${productId}:${marketplace}`]=String(error).slice(0,300);
 batch.lastIssue=`${storeName(marketplace)}: ${String(error).slice(0,300)}`;
 if(retry){batch.failures ||= {};batch.blockedUntil ||= {};batch.failures[marketplace]=(batch.failures[marketplace]||0)+1;}
 batch.issues.push({productId,marketplace,error:String(error).slice(0,500),at:new Date().toISOString()});
 if(batch.issues.length>1000)batch.issues.shift();
 if(retry){batch.retryIds ||= [];if(!batch.retryIds.includes(productId))batch.retryIds.push(productId);}
}
async function automaticWrite(body){
 for(let attempt=0;;attempt++){
  try{return await api('POST','/api/extension/import',body);}
  catch(error){if(paused||attempt>=2||![429,503,502,504].includes(error.status)&&error.status)throw error;await sleep(attempt?15000:5000);}
 }
}
window.addEventListener('pagehide',()=>chrome.power?.releaseKeepAwake());
async function auditExistingOffers(key){
 const item=target(),batch=state.generalBatch;batch.audited ||= {};
 for(const link of [...item.links].filter(selectedLink)){
  if(paused)break;
  const checkKey=`${key}:${link.id}`;
  if(!link.id||(batch.audited[checkKey]&&batch.audited[checkKey].status!=='pending'))continue;
  message(`Conferindo preço e compatibilidade: ${item.product_name} · ${storeName(link.marketplace)}…`);
  storeJob(key,link.marketplace,'checking',{title:item.product_name});await save();
  try{
   if(!['amazon','mercado-livre','magalu','shopee','kabum'].includes(link.marketplace))throw new Error('Loja não reconhecida; link preservado para revisão.');
   let url=link.product_url;
   if(link.marketplace==='amazon'&&/^[A-Z0-9]{10}$/.test(link.external_id))url=`https://www.amazon.com.br/dp/${link.external_id}`;
   if(link.marketplace==='mercado-livre'&&/^(?:item-)?MLB\d+$/.test(link.external_id))url=`https://produto.mercadolivre.com.br/MLB-${link.external_id.replace(/^(?:item-)?MLB/,'')}-produto`;
   if(link.marketplace==='shopee'){const shopeeId=core.identity('shopee',url)||String(link.external_id||'');const itemId=shopeeId.match(/^SHP\d+-(\d+)$/)?.[1];if(itemId)url=`https://affiliate.shopee.com.br/offer/product_offer/${itemId}`;}
   const pageUrl=new URL(url);if(pageUrl.protocol!=='https:'||pageUrl.username||pageUrl.password||pageUrl.port||!/(?:^|\.)(?:amazon\.com\.br|mercadolivre\.com\.br|kabum\.com\.br|shopee\.com\.br|magazinevoce\.com\.br|magazineluiza\.com\.br|meli\.la|amzn\.to|awin1\.com|tidd\.ly)$/.test(pageUrl.hostname))throw new Error('Endereço da oferta não reconhecido; link preservado para revisão.');
   const id=await open(url,true,true);await waitTab(id);
   const read=await readWithReload(id,async()=>{
    if(link.marketplace==='shopee'&&new URL(url).hostname==='affiliate.shopee.com.br'){const capture=await execute(id,['shopee-portal.js'],'comparacelShopeeCollect',[],'MAIN');const itemCondition=await execute(id,['shopee-portal.js'],'comparacelShopeeCondition',[],'MAIN');return {capture,itemCondition};}
    const collect=()=>execute(id,['discovery-core.js','collect.js','discovery-reader.js','maintenance-reader.js'],'comparacelReadMaintenance');
    try{return await collect();}catch(error){if(link.marketplace!=='amazon'||!/preço principal não está disponível/.test(error.message))throw error;await execute(id,['collect.js'],'prepareProductCollection');return collect();}
   },'Conferindo oferta cadastrada');
   const result=await automaticWrite({mode:'maintenance-offer',runId:batch.runId,productId:key,offerId:link.id,expectedUrl:link.product_url,capture:read.capture,itemCondition:read.itemCondition});
   if(result.status==='removed'){item.links=item.links.filter(other=>other.id!==link.id);batch.removed=(batch.removed||0)+1;}
   else if(result.status!=='pending'){link.available=result.status==='verified';link.verified=result.status==='verified';}
   if(result.status==='verified'){batch.updated=(batch.updated||0)+1;batch.pricesUpdated=(batch.pricesUpdated||0)+1;}
   if(result.status==='pending'){recordGeneralIssue(key,link.marketplace,'Compatibilidade ou condição ainda não confirmada. Link preservado para revisão.');if(batch.pass===1){batch.retryIds ||= [];if(!batch.retryIds.includes(key))batch.retryIds.push(key);}}
   batch.audited[checkKey]={status:result.status,decisionId:result.decisionId,price:result.price,at:new Date().toISOString()};persistedGroups=undefined;
   storeJob(key,link.marketplace,result.status==='verified'?'saved':'review',{price:result.price,message:result.status==='removed'?'Link incompatível retirado e arquivado.':result.status==='verified'?'Compatibilidade e preço confirmados.':result.status==='unavailable'?'Oferta sem estoque; buscando substituta.':'Pendente; link preservado.'});
   await save();render();await closeTab();
  }catch(error){
   if(paused)break;
   if(mustStopAutomation(error))throw error;
   if(error.status===409)await refreshMaintenanceProduct(key).catch(()=>{});
   // A failed read is no evidence against the link: keep it counted so no extra offer is searched.
   recordGeneralIssue(key,link.marketplace,error.message);noteStoreGate(link.marketplace,error);
   if(batch.pass===1){batch.retryIds ||= [];if(!batch.retryIds.includes(key))batch.retryIds.push(key);}
   storeJob(key,link.marketplace,'review',{message:error.message});await closeTab().catch(()=>{});await save();
  }
 }
}
async function finishMaintenance(key){
 let result;try{result=await automaticWrite({mode:'maintenance-finalize',runId:state.generalBatch.runId,productId:key});}catch(error){if(mustStopAutomation(error))throw error;recordGeneralIssue(key,'catalog',error.message,true);result={reactivated:false,verifiedOffers:0,pendingOffers:target().links.length||1,error:error.message};}
 if(selectedMarketplace()!=='all'&&!result.error)result.pendingOffers=target().links.filter(selectedLink).filter(link=>!['verified','removed','unavailable'].includes(state.generalBatch.audited?.[`${key}:${link.id}`]?.status)).length;
 if(result.reactivated){state.generalBatch.reactivated=(state.generalBatch.reactivated||0)+1;target().isActive=true;persistedGroups=undefined;}
 state.generalBatch.maintenanceResults ||= {};state.generalBatch.maintenanceResults[key]=result;state.generalBatch.completion ||= {};const missing=missingStoresFor(target());state.generalBatch.completion[key]={complete:missing.length===0&&result.pendingOffers===0,missing,pendingOffers:result.pendingOffers,checkedAt:new Date().toISOString()};await save();
}
function appendRetryPass(){
 const batch=state.generalBatch;
 if(batch.cursor>=batch.ids.length&&batch.pass===1&&batch.retryIds?.length){batch.ids.push(...batch.retryIds);batch.retryIds=[];batch.pass=2;}
}
// A captcha or login on one store pauses that store with a growing cool-down
// instead of opening page after page on it; the other stores keep working.
const STORE_COOLDOWN=20*60000,STORE_COOLDOWN_MAX=4*3600000;
function noteStoreGate(marketplace,error){
 const batch=state.generalBatch;if(!state.generalRun||!batch||!storeGate(error))return;
 batch.gateCount ||= {};batch.blockedUntil ||= {};
 const count=batch.gateCount[marketplace]=(batch.gateCount[marketplace]||0)+1;
 batch.blockedUntil[marketplace]=Date.now()+Math.min(STORE_COOLDOWN_MAX,STORE_COOLDOWN*2**(count-1));
 message(`${storeName(marketplace)} pediu verificação ou login. Loja pausada até ${new Date(batch.blockedUntil[marketplace]).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}; as outras lojas continuam.`);
}
const storeBlocked=marketplace=>(state.generalBatch?.blockedUntil?.[marketplace]||0)>Date.now();
async function runGeneralBatch(){
 state.generalRun=true;chrome.power?.requestKeepAwake('system');
 try{
  if(state.generalBatch&&((state.generalBatch.scope&&state.generalBatch.scope!==queueScope())||(state.generalBatch.marketplaceSelection||'all')!==selectedMarketplace()))restoreQueue();
 if(state.generalBatch&&state.generalBatch.policyVersion!==15){
   const previous=state.generalBatch;
   const ids=core.resumeQueueIds(state.groups,eligibleQueue(),previous,marketplaces);
   state.generalBatch={...previous,ids:ids.length?ids:eligibleQueue().map(item=>item.id),cursor:0,current:null,pass:1,retryIds:[],failures:{},blockedUntil:{},savedByProduct:{},updated:0,affiliateGenerated:0,issueCount:0,issues:[],lastIssue:null,candidateAttempts:{},policyVersion:15,scope:queueScope(),marketplaceSelection:selectedMarketplace(),jobs:{}};
   message('Retomando os produtos que ficaram pendentes com as regras anteriores.');await save();
  }

  if(!state.generalBatch||state.generalBatch.cursor>=state.generalBatch.ids.length){
   const pendingIds=Object.keys(state.generalBatch?.pending||{}).map(key=>key.split(':')[0]);
   const available=new Set(state.groups.map(item=>item.id));
   const ids=[...new Set([...pendingIds.filter(id=>available.has(id)),...eligibleQueue().map(item=>item.id)])];
   state.generalBatch={ids,cursor:0,pass:1,scope:queueScope(),marketplaceSelection:selectedMarketplace(),policyVersion:15,jobs:{},issues:[],issueCount:0,retryIds:[]};
  }
  if(maintenanceMode())state.generalBatch.runId ||= 'run-'+crypto.randomUUID();
  state.generalBatch.ids=core.syncQueueIds(state.generalBatch,eligibleQueue());
  while(state.generalBatch.cursor<state.generalBatch.ids.length&&!paused){
   const key=state.generalBatch.ids[state.generalBatch.cursor];if(state.generalBatch.current!==key||state.targetKey!==key)chooseProduct(key);
   if(!target()){state.generalBatch.cursor++;continue;}
   if(maintenanceMode())await auditExistingOffers(key);
   if(paused)break;
   const missingStores=missingStoresFor(target());
   if(!missingStores.length||(maintenanceMode()&&target().maintenanceEligible===false)){if(maintenanceMode()&&target().maintenanceEligible===false)recordGeneralIssue(key,'catalog','Fora do recorte editorial: links existentes conferidos, sem novas ofertas ou reativação automática.');if(maintenanceMode())await finishMaintenance(key);state.generalBatch.cursor++;state.generalBatch.current=null;appendRetryPass();await save();render();continue;}
   // Work only on stores whose affiliate link is missing from this existing product.
   if(state.generalBatch.current!==key){state.candidates=[];state.searched=marketplaces.filter(store=>!missingStores.includes(store));state.searchStats={};state.generalBatch.current=key;
    for(const link of target().links.filter(link=>missingStores.includes(link.marketplace)).slice(0,6)){
     let url=link.product_url;const id=String(link.external_id||'');
     if(!core.identity(link.marketplace,url)){
      if(link.marketplace==='amazon'&&/^[A-Z0-9]{10}$/.test(id))url=`https://www.amazon.com.br/dp/${id}`;
      else if(link.marketplace==='mercado-livre'&&/^MLB\d+$/.test(id))url=`https://produto.mercadolivre.com.br/MLB-${id.slice(3)}-produto`;
      else continue;
     }
     state.candidates.push({marketplace:link.marketplace,url,...(link.marketplace==='shopee'&&core.identity('shopee',url)?{portalUrl:'https://affiliate.shopee.com.br/offer/product_offer/'+core.identity('shopee',url).split('-').at(-1)}:{}),title:target().product_name,selected:false,imported:false,capture:null,affiliateUrl:'',price:null,sales:null});
    }
   }
   renderGroups();render();await save();
   const blocked=missingStores.filter(storeBlocked);
   if(blocked.length&&marketplaces.every(storeBlocked)){
    const until=Math.min(...blocked.map(store=>state.generalBatch.blockedUntil[store]));
    message(`Todas as lojas pendentes pediram verificação ou login. Automação pausada; resolva nas lojas ou retome depois das ${new Date(until).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}.`);
    paused=true;break;
   }
   for(const marketplace of missingStores){
    if(state.generalBatch.savedByProduct?.[key]?.[marketplace]?.length)continue;
    if(storeBlocked(marketplace)){recordGeneralIssue(key,marketplace,`${storeName(marketplace)} em pausa após pedir verificação ou login.`,true);storeJob(key,marketplace,'waiting_user',{message:'Loja em pausa após pedir verificação ou login; será tentada de novo.'});continue;}
    storeJob(key,marketplace,'searching');await save();
    await search([marketplace]);if(paused)break;
    let saved=state.generalBatch.savedByProduct?.[key]?.[marketplace]?.length || 0;
    state.generalBatch.candidateAttempts ||= {};
    const attemptKey=`${key}:${marketplace}`;
    const attempted=state.generalBatch.candidateAttempts[attemptKey] ||= [];
    for(const candidate of core.nextAutomaticCandidates(state.candidates.filter(c=>c.marketplace===marketplace&&!c.imported),target(),attempted,true)){
     if(paused||saved>=automaticStoreLimit)break;
     attempted.push(core.identity(candidate.marketplace,candidate.url)||candidate.url);
     storeJob(key,marketplace,'checking',{title:candidate.title,message:`Conferindo candidato ${attempted.length} de ${core.automaticCandidateLimit}: ${candidate.title}`});await save();
     try{await prepareCandidate(candidate);}catch(error){
      if(paused)break;candidate.error=error.message;recordGeneralIssue(key,marketplace,error.message,!['CANDIDATE_UNAVAILABLE','AFFILIATE_UNAVAILABLE'].includes(error.code));noteStoreGate(marketplace,error);if(storeBlocked(marketplace))break;storeJob(key,marketplace,storeGate(error)?'waiting_user':'error',{message:error.message});if(mustStopAutomation(error))throw error;await closeTab().catch(()=>{});await save();continue;
     }
     if(candidate.reuseCapture&&candidate.capture&&candidate.affiliateUrl&&candidate.condition==='new'&&candidate.shippingOrigin!=='international'){
      await sleep(Math.max(0,lastWriteAt+4100-Date.now()));if(paused)break;lastWriteAt=Date.now();
      try{
       const reused=await automaticWrite({mode:'reuse-capture',capture:candidate.capture.raw,affiliateUrl:candidate.affiliateUrl,itemCondition:candidate.condition,shippingOrigin:candidate.shippingOrigin});
       candidate.imported=true;candidate.selected=false;candidate.reusedProductId=reused.product.id;
       if(reused.product.id===key){
        const offer=reused.product.offers?.find(offer=>offer.url===candidate.affiliateUrl);
        const links=target().links;const previous=links.find(link=>link.marketplace===marketplace&&link.external_id===candidate.capture.externalId);
        const value={id:offer?.id,marketplace,available:true,verified:true,external_id:candidate.capture.externalId,product_url:candidate.affiliateUrl};
        if(previous)Object.assign(previous,value);else links.push(value);
        state.generalBatch.savedByProduct ||= {};state.generalBatch.savedByProduct[key] ||= {};state.generalBatch.savedByProduct[key][marketplace] ||= [];
        const ids=state.generalBatch.savedByProduct[key][marketplace];if(!ids.includes(candidate.capture.externalId))ids.push(candidate.capture.externalId);saved=ids.length;
        state.generalBatch.updated=(state.generalBatch.updated||0)+1;
        if(maintenanceMode()&&offer?.id){state.generalBatch.audited ||= {};state.generalBatch.audited[`${key}:${offer.id}`]={status:'verified',price:candidate.capture.price};}
        persistedGroups=undefined;
       }
       state.generalBatch.reused=(state.generalBatch.reused||0)+1;
       state.generalBatch.createdProducts=(state.generalBatch.createdProducts||0)+(reused.created?1:0);
       state.generalBatch.reusedCaptures ||= [];state.generalBatch.reusedCaptures.push({sourceProductId:key,productId:reused.product.id,name:reused.name,created:reused.created,marketplace,affiliateUrl:candidate.affiliateUrl,at:new Date().toISOString()});
       storeJob(key,marketplace,'reused',{message:reused.created?`Novo produto publicado: ${reused.name}`:`Oferta aproveitada em ${reused.name}`,price:candidate.capture.price});
      }catch(error){candidate.error=error.message;recordGeneralIssue(key,marketplace,error.message,error.status!==409);storeJob(key,marketplace,'review',{message:error.message});if(mustStopAutomation(error))throw error;}
      await save();render();await closeTab();continue;
     }
     if(!candidate.identityVerified||!candidate.capture||!candidate.affiliateUrl||candidate.condition!=='new'||candidate.shippingOrigin==='international'){candidate.selected=false;candidate.error ||= 'Condição de produto novo não comprovada. Oferta não publicada.';recordGeneralIssue(key,marketplace,candidate.error);storeJob(key,marketplace,'review',{message:candidate.error});await save();continue;}
     message(`Atualizando ${target().product_name} · ${storeName(marketplace)}…`);
     await sleep(Math.max(0,lastWriteAt+4100-Date.now()));if(paused)break;lastWriteAt=Date.now();
     storeJob(key,marketplace,'saving');
     let savedOfferResult;
     try{savedOfferResult=await automaticWrite({mode:'offer',automatic:true,productId:key,capture:candidate.capture.raw,affiliateUrl:candidate.affiliateUrl,...(maintenanceMode()?{maintenance:true,runId:state.generalBatch.runId}:{})});}
     catch(error){candidate.error=error.message;recordGeneralIssue(key,marketplace,error.message,error.status!==409);storeJob(key,marketplace,'error',{message:error.message});if(mustStopAutomation(error))throw error;await save();await closeTab().catch(()=>{});if([400,409,422].includes(error.status))continue;break;}
     candidate.imported=true;candidate.selected=false;
     const addedOffer=savedOfferResult?.product?.offers?.find(offer=>offer.url===candidate.affiliateUrl);
     target().links.push({id:addedOffer?.id,marketplace,available:true,verified:true,external_id:candidate.capture.externalId,product_url:candidate.affiliateUrl});
     if(maintenanceMode()&&addedOffer?.id){state.generalBatch.audited ||= {};state.generalBatch.audited[`${key}:${addedOffer.id}`]={status:'verified',price:candidate.capture.price};}persistedGroups=undefined;
     delete state.generalBatch.pending?.[`${key}:${marketplace}`];
     storeJob(key,marketplace,'saved',{externalId:candidate.capture.externalId,affiliateUrl:candidate.affiliateUrl,price:candidate.capture.price});
     state.generalBatch.savedByProduct ||= {};state.generalBatch.savedByProduct[key] ||= {};state.generalBatch.savedByProduct[key][marketplace] ||= [];
     const savedIds=state.generalBatch.savedByProduct[key][marketplace];if(!savedIds.includes(candidate.capture.externalId))savedIds.push(candidate.capture.externalId);saved=savedIds.length;
     state.generalBatch.updated=(state.generalBatch.updated||0)+1;message(`Oferta salva na base: ${target().product_name} · ${storeName(marketplace)}.`);if(state.generalBatch.failures)state.generalBatch.failures[marketplace]=0;if(state.generalBatch.gateCount)state.generalBatch.gateCount[marketplace]=0;await save();render();await closeTab();
    }
    if(!saved && state.generalBatch.jobs?.[`${key}:${marketplace}`]?.status==='checking')storeJob(key,marketplace,'review',{message:state.generalBatch.pending?.[`${key}:${marketplace}`]||'Nenhum candidato teve identidade comprovada.'});
   }
   if(paused)break;
   if(maintenanceMode())await finishMaintenance(key);
   const stillMissing=missingStoresFor(target());
   state.generalBatch.completion ||= {};
   state.generalBatch.completion[key]={complete:stillMissing.length===0&&!(state.generalBatch.maintenanceResults?.[key]?.pendingOffers>0),missing:stillMissing,pendingOffers:state.generalBatch.maintenanceResults?.[key]?.pendingOffers||0,checkedAt:new Date().toISOString()};
   for(const store of stillMissing){
    const stats=state.searchStats?.[store];
    const reason=state.generalBatch.jobs?.[`${key}:${store}`]?.message||state.generalBatch.pending?.[`${key}:${store}`]||(stats?`${stats.total} anúncios lidos; ${stats.available} candidatos compatíveis. Nenhum afiliado pôde ser confirmado.`:'Nenhuma oferta nova compatível com afiliado válido foi obtida.');
    state.generalBatch.pending ||= {};state.generalBatch.pending[`${key}:${store}`]=reason;
    storeJob(key,store,'review',{message:reason});
   }
   if(stillMissing.length&&state.generalBatch.pass===1){state.generalBatch.retryIds ||= [];if(!state.generalBatch.retryIds.includes(key))state.generalBatch.retryIds.push(key);}
   message(stillMissing.length?`Produto pendente: falta ${stillMissing.map(storeName).join(' e ')}. Será buscado novamente.`:'Produto completo na seleção: '+executionStores()+'.');
   state.candidates=[];state.searched=[];state.searchStats={};state.generalBatch.cursor++;state.generalBatch.current=null;
   appendRetryPass();
   await save();render();
  }
  if(!paused)message(`Busca de afiliados encerrada. ${state.generalBatch.issueCount||0} anúncios ignorados ou falhas registrados no relatório. Cada oferta nova comprovada foi salva diretamente na base, sem aguardar revisão.`);
 }finally{chrome.power?.releaseKeepAwake();state.generalRun=false;await save();render();}
}
chrome.storage.onChanged?.addListener((changes,area)=>{
 if(area==='local'&&changes['comparacel:automation-control']?.newValue?.action==='pause'&&state.generalRun){paused=true;message('Pausando após a operação atual. O progresso será preservado.');void save();}
});
$('#general-report').addEventListener('click',()=>{
 const blob=new Blob([JSON.stringify(state.generalBatch||{issues:[]},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='comparacel-'+selectedMarketplace()+'-'+queueScope()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('#queue-sync').addEventListener('click',()=>void task('queue-sync',async()=>{const items=await queue();reconcileCatalog(items);if(!state.generalBatch){renderGroups();render();message(`${eligibleQueue().length} produtos elegíveis. Inicie a execução para montar a fila.`);return;}const before=state.generalBatch.ids.length;state.generalBatch.ids=core.syncQueueIds(state.generalBatch,eligibleQueue());await save();renderGroups();render();message(`${state.generalBatch.ids.length-before} produtos adicionados à execução. Progresso e ofertas salvas foram preservados.`);}));
$('#queue-scope').addEventListener('change',()=>{archiveQueue();restoreQueue();render();void save();void task('load',async()=>{reconcileCatalog(await queue());renderGroups();render();await save();});});
$('#marketplace-scope').addEventListener('change',()=>{
 const next=$('#marketplace-scope').value,previous=state.marketplaceSelection||'all';
 if(running){$('#marketplace-scope').value=previous;return;}
 $('#marketplace-scope').value=previous;archiveQueue();setMarketplace(next);restoreQueue();
 state.candidates=[];state.searched=[];state.searchStats={};state.targetKey='';state.phase=null;
 renderGroups();render();void save();void task('load',async()=>{await closeTab();reconcileCatalog(await queue());renderGroups();render();await save();message('Loja selecionada: '+executionStores()+'. O progresso das outras lojas foi preservado.');});
});
$('#filter').addEventListener('input',()=>{render();});
$('#general-start').addEventListener('click',()=>void task('general-batch',runGeneralBatch));
$('#manual-batch-start').addEventListener('click',()=>void task('discovery-batch',runDiscoveryBatch));
