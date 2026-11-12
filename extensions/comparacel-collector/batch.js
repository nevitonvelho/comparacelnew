/* global chrome */
const $ = selector => document.querySelector(selector);
const storageKey = "priceBatch";
const marketplaceNames = {amazon:"Amazon",mercadolivre:"Mercado Livre",shopee:"Shopee",magalu:"Magazine Luiza"};
const allMarketplaces = Object.keys(marketplaceNames);
const marketplaceOrigins = {magalu:["https://magazinevoce.com.br/*","https://www.magazinevoce.com.br/*","https://magazineluiza.com.br/*","https://www.magazineluiza.com.br/*"],amazon:["https://*.amazon.com.br/*"],mercadolivre:["https://*.mercadolivre.com.br/*"],shopee:["https://shopee.com.br/*","https://www.shopee.com.br/*"]};
function selectedMarketplaces() { return [...document.querySelectorAll('input[name="marketplace"]:checked')].map(input=>input.value); }
function selectionMatchesQueue() { const selected=selectedMarketplaces();const loaded=state?.marketplaces || allMarketplaces;return selected.length===loaded.length && selected.every(source=>loaded.includes(source)); }
let config, state, running = false, pauseRequested = false, lastWriteAt = 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Marketplaces block accounts that load product pages back to back.
const STORE_INTERVAL = [7000, 15000];
// Repeated failures in one store mean a block or a layout change, not missing stock.
const MAX_STORE_FAILURES = 3, MAX_STORE_MISSING_PRICES = 5;
const lastOpenAt = {}, storeFailures = {}, storeMissingPrices = {};
for (const source of ["amazon", "mercadolivre", "shopee", "magalu"]) { storeFailures[source] = 0; storeMissingPrices[source] = 0; }
async function paceStore(source) {
  const [min, max] = STORE_INTERVAL;
  const wait = (lastOpenAt[source] || 0) + min + Math.random() * (max - min) - Date.now();
  if (wait > 0) {
    $("#status").textContent = `Aguardando ${Math.ceil(wait / 1000)} s antes do próximo anúncio desta loja…`;
    const until = Date.now() + wait;
    while (Date.now() < until && !pauseRequested) await sleep(Math.min(500, until - Date.now()));
  }
  lastOpenAt[source] = Date.now();
}
// Condition and fulfilment of the offer currently selected on the page.
async function offerSafety(tabId, source) {
  if (source === "shopee") return {condition: "unknown", shipping: "unknown"};
  await chrome.scripting.executeScript({target: {tabId}, files: ["discovery-core.js", "discovery-reader.js"]});
  const [result] = await chrome.scripting.executeScript({target: {tabId}, func: () => {
    try { return {condition: globalThis.comparacelReadCondition(), shipping: globalThis.comparacelReadShippingOrigin()}; }
    catch { return {condition: "unknown", shipping: "unknown"}; }
  }});
  return result?.result || {condition: "unknown", shipping: "unknown"};
}
function isTabBusy(error) {
	return /tabs cannot be edited right now|user may be dragging a tab/i.test(String(error?.message || error || ''));
}

async function editTab(operation) {
	for (let attempt = 0; ; attempt++) {
		try { return await operation(); }
		catch (error) {
			if (!isTabBusy(error)) throw error;
			if (attempt >= 5) { error.tabBusy = true; throw error; }
			$('#status').textContent = 'O Chrome está ocupado com as abas. Tentando novamente…';
			await sleep(Math.min(500 * 2 ** attempt, 4000));
		}
	}
}

function offerKey(item) { return JSON.stringify([item.productId, item.storeId, item.identity, item.offerUrl, item.pageUrl]); }

function recoverFailures(saved, shouldRetry) {
	if (!saved) return 0;
	const failed = saved.results.filter((result) => !result.ok && shouldRetry(result));
	const ids = new Set(failed.map((item) => offerKey(item)));
	const processed = saved.queue.slice(0, saved.index);
	const retry = processed.filter((item) => ids.has(offerKey(item)));
	if (!retry.length) return 0;
	const completed = processed.filter((item) => !ids.has(offerKey(item)));
	saved.queue = [...completed, ...retry, ...saved.queue.slice(saved.index)];
	saved.index = completed.length;
	saved.results = saved.results.filter((result) => result.ok || !ids.has(offerKey(result)));
	return retry.length;
}

function recoverTabFailures(saved) { return recoverFailures(saved, result => isTabBusy(result.error)); }
function affiliateFailure(result) { return ["amazon", "mercadolivre"].includes(result.source) && /link gerado|afiliado|geração.*link.*Amazon/i.test(result.error || ""); }
function recoverAffiliateFailures(saved) { return recoverFailures(saved, affiliateFailure); }
function recoverShopeeFailures(saved) { return recoverFailures(saved, result => result.source === "shopee"); }

async function api(method, body, query = "") {
  const response = await fetch(`${config.site}/api/extension/import${query}`, {
    method, headers: {Authorization: `Bearer ${config.key}`, "Content-Type": "application/json"},
    body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.timeout(70000)
  });
  const data = await response.json();
  if (!response.ok) { const error = new Error(data.error || `Falha HTTP ${response.status}`); error.status = response.status; throw error; }
  return data;
}
async function save() { await chrome.storage.local.set({[storageKey]: state}); render(); }
function render() {
  const completed = state?.index || 0, total = state?.queue.length || 0;
  $("#progress").max = Math.max(total, 1); $("#progress").value = completed;
  const unavailable = state?.results.filter(result => result.ok && result.unavailable).length || 0;
  const updated = state?.results.filter(result => result.ok && !result.unavailable).length || 0;
  $("#counts").textContent = `${completed} de ${total} ofertas conferidas; ${updated} atualizadas; ${unavailable} indisponíveis; ${completed - updated - unavailable} para revisão.`;
  $("#remaining-count").textContent = total - completed;
  $("#updated-count").textContent = updated;
  $("#failed-count").textContent = completed - updated - unavailable;
  $("#unavailable-count").textContent = unavailable;
  const filter = $("#list-filter").value;
  const resultsByOffer = new Map((state?.results || []).map(result => [offerKey(result), result]));
  const list = $("#queue-list"); list.replaceChildren();
  let shown = 0;
  for (const [index, item] of (state?.queue || []).entries()) {
    const pending = index >= completed, current = index === completed;
    const result = pending ? null : resultsByOffer.get(offerKey(item));
    if (filter === "pending" && !pending || filter === "failed" && (!result || result.ok)) continue;
    const li = document.createElement("li"), link = document.createElement("a"), detail = document.createElement("small");
    const store = marketplaceNames[item.source];
    li.dataset.status = pending ? (current && running ? "current" : "pending") : result?.ok ? "done" : "failed";
    link.href = item.pageUrl; link.target = "_blank"; link.rel = "noopener noreferrer";
    link.textContent = `${index + 1}. ${item.name}`;
    detail.textContent = `${store} · ${pending ? (current && running ? "Conferindo agora" : "Aguardando") : result?.ok ? (result.unavailable ? "Indisponível" : "Atualizada") : result?.error || "Para revisão"}`;
    li.append(link, detail); list.append(li); shown++;
  }
  $("#list-summary").textContent = shown ? `${shown} ${shown === 1 ? "oferta na lista" : "ofertas na lista"}.` : filter === "failed" ? "Nenhuma falha registrada." : filter === "pending" ? "Nenhum link restante." : "Carregue as ofertas para começar.";
  const selected=selectedMarketplaces(), selectionChanged=Boolean(state) && !selectionMatchesQueue();
  $("#marketplaces").disabled=running;
  $("#marketplace-help").textContent=!selected.length ? "Selecione pelo menos um marketplace." : selectionChanged ? "Seleção alterada. Carregue as ofertas selecionadas para iniciar uma nova fila." : `Lojas selecionadas: ${selected.map(source=>marketplaceNames[source]).join(", ")}.`;
  $("#start").disabled = running || !selected.length || selectionChanged || !total || completed >= total;
  $("#start").textContent = completed || state?.tabId ? "Continuar atualização" : "Iniciar atualização";
  $("#retry-affiliate").disabled = (running || selectionChanged) || !state?.results.some(result => !result.ok && affiliateFailure(result));
  $("#retry-shopee").disabled = (running || selectionChanged) || !state?.results.some(result => !result.ok && result.source === "shopee");
  $("#load").disabled = running || !selected.length; $("#pause").disabled = !running;
  $("#skip").hidden = running || !state?.tabId || completed >= total;
  $("#results").replaceChildren();
  for (const result of state?.results || []) {
    const li = document.createElement("li"), link = document.createElement("a");
    link.href = result.pageUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = result.name;
    li.append(link, ` — ${result.ok ? (result.unavailable ? "Oferta marcada como indisponível" : (result.affiliateUpdated ? "Preço e link de afiliado atualizados" : "Preço atualizado")) : result.error}`); $("#results").append(li);
  }
}
async function closeTab() {
  if (state.tabId) await editTab(() => chrome.tabs.remove(state.tabId)).catch(error => { if (!/no tab with id|invalid tab id/i.test(error.message)) throw error; });
  state.tabId = null;
}
async function collect(tabId) {
  const initialTab = await chrome.tabs.get(tabId);
  const shopee = /^https:\/\/(?:www\.)?shopee\.com\.br\//i.test(initialTab.url || "");
  const startedAt = Date.now();
  const deadline = startedAt + 45000;
  let unavailableCapture = null;
  let attempts = 0, previousUrl;
  while (Date.now() < deadline) {
    if (pauseRequested) return null;
    const tab = await chrome.tabs.get(tabId);
    if (tab.status !== "complete") { await sleep(500); continue; }
    if (previousUrl !== tab.url) { attempts = 0; previousUrl = tab.url; }
    let data;
    try {
      await chrome.scripting.executeScript({target: {tabId}, files: ["collect.js"]});
      const [result] = await chrome.scripting.executeScript({target: {tabId}, func: () => {
        const name=document.querySelector("#productTitle")?.textContent.trim();
        const availability=[...document.querySelectorAll("#availability, #outOfStock, #availabilityInsideBuyBox_feature_div")].filter(node=>node.getClientRects().length).map(node=>node.textContent).join(" ");
        if(location.hostname.endsWith("amazon.com.br") && /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}(?:\/|$)/i.test(location.pathname) && name && /não disponível|atualmente indisponível|temporariamente indisponível|currently unavailable/i.test(availability)) {
          return {explicitUnavailable:true,capture:{version:1,source:"amazon",pageUrl:location.href,capturedAt:new Date().toISOString(),name:name.slice(0,300),price:null,condition:"standard",brand:"Genérico",description:"",imageUrl:"",specs:[]}};
        }
        try { return {capture: globalThis.collectProduct()}; } catch (error) {
          const name = document.querySelector("#productTitle, .ui-pdp-title, h1")?.textContent.trim();
          // Missing price on an identifiable product page; never synthesize a
          // capture for a challenge, failed navigation or a generic error page.
          const missingPrice = /preço principal|confirmar o preço/.test(error.message);
          const capture = missingPrice && name ? {version: 1, source: /magazinevoce|magazineluiza/.test(location.hostname) ? "magalu" : location.hostname.includes("shopee") ? "shopee" : location.hostname.includes("amazon") ? "amazon" : "mercadolivre", pageUrl: location.href, capturedAt: new Date().toISOString(), name: name.slice(0,300), price: null, condition: "standard", brand: "Genérico", description: "", imageUrl: "", specs: []} : null;
          const host=location.hostname;
          const listing=/^(?:lista\.mercadolivre\.com\.br)$/.test(host) || host.includes("amazon.com.br") && /^\/(?:s|b|gp\/bestsellers)(?:\/|$)/.test(location.pathname);
          return {error: error.message, unavailableCapture: capture, invalidPage: listing};
        }
      }});
      data = result?.result;
    } catch (error) {
      if (/verification|captcha|\/login|signin/i.test(tab.url || "")) error.blocked = true;
      if (error.blocked) throw error;
      if (/frame.*removed|frame.*not found|context.*invalidated|cannot access contents|no frame/i.test(error.message)) { await sleep(500); continue; }
      throw error;
    }
    if (data?.explicitUnavailable && data.capture) return data.capture;
    if (data?.capture?.price != null) return data.capture;
    if (data?.capture) unavailableCapture = data.capture;
    const message = data?.error || "Não foi possível ler o anúncio.";
    if(data?.invalidPage){const error=new Error("O link abriu uma listagem em vez do anúncio. Link desativado para correção.");error.invalidPage=true;throw error;}
    if (/verificação|captcha|login/i.test(message)) { const error = new Error(message); error.blocked = true; throw error; }
    if (shopee && /selecione uma variação/i.test(message)) {
      const error = new Error(`${message} Selecione na aba aberta e clique em Continuar.`);
      error.needsInteraction = true;
      throw error;
    }
    attempts++;
    if (data?.unavailableCapture) unavailableCapture = data.unavailableCapture;
    // Let client-side prices load before declaring an identifiable offer unavailable.
    if (attempts >= 3 && unavailableCapture && Date.now() - startedAt >= 12000) return unavailableCapture;
    await sleep(1500);
  }
  const error = new Error(shopee ? "Não consegui confirmar o preço da Shopee após aguardar 45 segundos. Confira o carregamento, login e a variação na aba aberta e clique em Continuar." : "Não consegui ler o anúncio após aguardar 45 segundos. Confira a página aberta e clique em Continuar.");
  // A page that never loads (rate limit, error page, layout change) says nothing
  // about stock: the offer is kept and the item is reported for review.
  error.readTimeout = true;
  throw error;
}
async function refreshAffiliate(tabId, capture) {
  const amazon = capture.source === "amazon";
  await chrome.scripting.executeScript({target: {tabId}, world: "MAIN", files: [amazon ? "amazon-affiliate.js" : "affiliate.js"]});
  const [result] = await chrome.scripting.executeScript({target: {tabId}, world: "MAIN", args: [capture.pageUrl, amazon], func: async (url, amazon) => {
    try { return {url: await (amazon ? globalThis.comprarJogoGetAmazonAffiliateLink(url) : globalThis.comprarJogoGetAffiliateLink(url))}; }
    catch (error) { return {error: error.message}; }
  }});
  if (!result?.result?.url) {
    const error = new Error(result?.result?.error || "Não foi possível renovar o link de afiliado. Confira o painel na aba aberta e clique em Continuar.");
    error.needsInteraction = true;
    throw error;
  }
  if(amazon && new URL(result.result.url).searchParams.get("tag")!=="comparacel06-20")throw new Error("O afiliado Amazon retornou uma tag diferente de comparacel06-20. O link antigo não foi salvo.");
  return result.result.url;
}
async function run() {
  if (running || !state || state.index >= state.queue.length) return;
  await navigator.locks.request("comparacel-price-batch", {ifAvailable: true}, async lock => {
    if (!lock) { $("#status").textContent = "Já existe uma atualização aberta em outra tela da extensão."; return; }
    running = true; pauseRequested = false; render();
    try {
      if (state.cleanupPending) { await closeTab(); state.cleanupPending = false; await save(); }
      while (state.index < state.queue.length && !pauseRequested) {
        const item = state.queue[state.index];
        $("#status").textContent = `Conferindo ${item.name} (${item.source === "shopee" ? "Shopee" : item.source === "magalu" ? "Magazine Luiza" : item.source === "amazon" ? "Amazon" : "Mercado Livre"})…`;
        try {
          if (state.tabId) {
            try { await chrome.tabs.get(state.tabId); } catch { state.tabId = null; }
          }
          if (!state.tabId) { await paceStore(item.source); if (pauseRequested) break; const tab = await editTab(() => chrome.tabs.create({url: item.pageUrl, active: true})); state.tabId = tab.id; await save(); }
          // Resuming keeps the current page so login, checks and variant choices survive.
          const activeTab = await editTab(() => chrome.tabs.update(state.tabId, {active: true}));
          if (activeTab?.windowId !== undefined) await chrome.windows.update(activeTab.windowId, {focused: true});
          const capture = await collect(state.tabId);
          if (!capture || pauseRequested) break;
          storeFailures[item.source] = 0;
          if (capture.price !== null) {
            storeMissingPrices[item.source] = 0;
            const safety = await offerSafety(state.tabId, item.source);
            if (safety.condition === "used" || safety.shipping === "international") {
              const error = new Error(safety.condition === "used" ? "A oferta principal agora é de produto usado ou recondicionado. Preço não salvo; revise o anúncio." : "A oferta principal agora tem envio internacional. Preço não salvo; revise o anúncio.");
              error.review = true; throw error;
            }
          } else if (++storeMissingPrices[item.source] >= MAX_STORE_MISSING_PRICES) {
            const error = new Error(`${MAX_STORE_MISSING_PRICES} anúncios seguidos desta loja sem preço. Pode ser mudança de layout ou bloqueio; nenhuma oferta foi desativada nesta leitura.`);
            error.blocked = true; storeMissingPrices[item.source] = 0; throw error;
          }
          const affiliateUrl = capture.price !== null && ["amazon", "mercadolivre"].includes(capture.source) ? await refreshAffiliate(state.tabId, capture) : undefined;
          if (pauseRequested) break;
          await sleep(Math.max(0, lastWriteAt + 4100 - Date.now()));
          if (pauseRequested) break;
          lastWriteAt = Date.now();
          const unavailable = capture.price === null;
          const saved=await api("POST", {mode: unavailable ? "unavailable" : "price", batch: true, productId: item.productId, storeId: item.storeId, offerUrl: item.offerUrl, expectedIdentity: item.identity, capture, affiliateUrl});
          if(affiliateUrl && !saved.product?.offers?.some(offer=>offer.storeId===item.storeId && offer.externalId===item.identity && offer.url===affiliateUrl)) {
            const error=new Error("O site não confirmou o novo link de afiliado na oferta salva. É necessário publicar a atualização do servidor antes de retomar o lote.");
            error.serverUnsupported=true;throw error;
          }
          state.results.push({...item, ok: true, unavailable, affiliateUpdated: Boolean(affiliateUrl)});
        } catch (error) {
          if (error.invalidPage) {
            await sleep(Math.max(0, lastWriteAt + 4100 - Date.now()));
            lastWriteAt=Date.now();
            try {
              // Use the established unavailable operation, also supported by older servers.
              // This payload identifies the saved offer to disable; no scraped price is supplied.
              await api("POST",{mode:"unavailable",batch:true,productId:item.productId,storeId:item.storeId,offerUrl:item.offerUrl,expectedIdentity:item.identity,capture:{version:1,source:item.source,pageUrl:item.pageUrl,capturedAt:new Date().toISOString(),name:item.name,price:null,condition:"standard",brand:"Genérico",description:"",imageUrl:"",specs:[]}});
              state.results.push({...item,ok:false,disabled:true,error:`Link desativado para correção: ${error.message}`});
            } catch(disableError) {
              $("#status").textContent=`Não consegui desativar o link: ${disableError.message}. Clique em Continuar para tentar novamente.`;
              pauseRequested=true;break;
            }
          } else {
          if (error.serverUnsupported || error.tabBusy || error.blocked || error.needsInteraction || [401, 403, 429].includes(error.status) || !error.status && /fetch|network|timeout/i.test(error.message)) {
            $("#status").textContent = error.tabBusy ? "Atualização pausada porque o Chrome está ocupado com as abas. Termine de mover as abas e clique em Continuar." : `${error.message} Atualização pausada. Resolva e clique em Continuar.`;
            if ((error.blocked || error.needsInteraction) && state.tabId) await editTab(() => chrome.tabs.update(state.tabId, {active: true})).catch(() => {});
            pauseRequested = true; break;
          }
          if (error.readTimeout && ++storeFailures[item.source] >= MAX_STORE_FAILURES) {
            storeFailures[item.source] = 0;
            $("#status").textContent = `${MAX_STORE_FAILURES} anúncios seguidos desta loja não carregaram. Pode ser bloqueio temporário ou mudança de layout. Atualização pausada; confira a aba aberta e clique em Continuar.`;
            if (state.tabId) await editTab(() => chrome.tabs.update(state.tabId, {active: true})).catch(() => {});
            pauseRequested = true; break;
          }
          state.results.push({...item, ok: false, error: error.readTimeout ? `${error.message} Oferta mantida.` : error.message});
          }
        }
        state.index++; state.cleanupPending = true; await save(); await closeTab(); state.cleanupPending = false; await save();
      }
      if (!pauseRequested) $("#status").textContent = "Atualização concluída. Confira as pendências abaixo.";
      else if ($("#status").textContent.startsWith("Pausando")) $("#status").textContent = "Atualização pausada. Clique em Continuar quando desejar.";
    } catch (error) { $("#status").textContent = error.tabBusy ? "O Chrome está ocupado com as abas. Termine de mover as abas e clique em Continuar para retomar." : `${error.message} Clique em Continuar para tentar novamente.`; }
    finally { running = false; await save(); }
  });
}
$("#list-filter").addEventListener("change", render);
$("#marketplaces").addEventListener("change",async()=>{
  render();
  await chrome.storage.local.set({batchMarketplaces:selectedMarketplaces()});
});
$("#load").addEventListener("click", async () => {
  $("#load").disabled = true;
  try {
    const marketplaces=selectedMarketplaces();
    if(!marketplaces.length)throw new Error("Selecione pelo menos um marketplace.");
    const data = await api("GET", null, "?queue=1");
    if (!Array.isArray(data.queue)) throw new Error("O site conectado ainda não suporta a fila. Atualize o servidor Comparacel e tente novamente.");
    await navigator.locks.request("comparacel-price-batch", {ifAvailable: true}, async lock => {
      if (!lock) throw new Error("Já existe uma atualização em andamento em outra tela.");
      if (state) await closeTab();
      state = {site: config.site, marketplaces, queue: data.queue.filter(item=>marketplaces.includes(item.source)), index: 0, results: [], tabId: null}; await save();
      $("#status").textContent = state.queue.length ? `${state.queue.length} ofertas na fila (${marketplaces.map(source=>marketplaceNames[source]).join(", ")}). Clique em Iniciar atualização.` : "Nenhuma oferta com identificador foi encontrada para os marketplaces selecionados.";
    });
  } catch (error) { $("#status").textContent = error.message; }
  finally { render(); }
});
$("#start").addEventListener("click", async () => {
  try {
    if(!selectionMatchesQueue())throw new Error("Carregue as ofertas dos marketplaces selecionados antes de iniciar.");
    const origins=(state?.marketplaces || allMarketplaces).flatMap(source=>marketplaceOrigins[source]);
    if (!await chrome.permissions.request({origins})) throw new Error("Permita acesso às lojas para atualizar os preços em lote.");
    // Reload progress in case another batch screen was used.
    const saved = (await chrome.storage.local.get(storageKey))[storageKey];
    if (saved?.site === config.site) state = saved;
    if(state?.queue.slice(state.index).some(item=>["amazon","mercadolivre"].includes(item.source))) {
      const support=await api("GET",null,"?capabilities=1");
      if(support.capabilities?.batchAffiliateRefresh!==true)throw new Error("O site conectado ainda não suporta salvar os novos afiliados em lote. Publique a atualização do servidor Comparacel antes de iniciar. Nenhuma oferta foi processada.");
    }
    await run();
  } catch (error) { $("#status").textContent = error.message; }
});
$("#pause").addEventListener("click", () => { pauseRequested = true; $("#status").textContent = "Pausando após a operação atual…"; });
$("#skip").addEventListener("click", async () => {
  await navigator.locks.request("comparacel-price-batch", {ifAvailable: true}, async lock => {
    if (!lock) return;
    state = (await chrome.storage.local.get(storageKey))[storageKey];
    if (!state || state.index >= state.queue.length) return;
    state.results.push({...state.queue[state.index], ok: false, error: "Separado para revisão manual."});
    state.index++; state.cleanupPending = true; await save(); await closeTab(); state.cleanupPending = false; await save(); $("#status").textContent = "Anúncio separado para revisão. Clique em Continuar.";
  });
});
(async () => {
  config = await chrome.storage.local.get(["site", "key", "batchMarketplaces"]);
  if (!config.site || !config.key) return;
  const saved = (await chrome.storage.local.get(storageKey))[storageKey];
  state = saved?.site === config.site ? saved : null;
  const selected=state?.marketplaces || config.batchMarketplaces || allMarketplaces;
  for(const input of document.querySelectorAll('input[name="marketplace"]'))input.checked=selected.includes(input.value);
  const recovered = recoverTabFailures(state);
  if (recovered) await save();
  render();
  $("#status").textContent = state ? "Progresso recuperado. Clique em Continuar ou carregue uma nova fila." : "Conectado. Carregue todas as ofertas.";
  if (recovered) $("#status").textContent = `${recovered} ofertas com falha temporária de abas recuperadas. Clique em Continuar para tentar novamente.`;
})();

$("#retry-shopee").addEventListener("click", async () => {
  try {
    await navigator.locks.request("comparacel-price-batch", {ifAvailable: true}, async lock => {
      if (!lock) throw new Error("Já existe uma operação em andamento. Pause antes de repetir.");
      state = (await chrome.storage.local.get(storageKey))[storageKey];
      if (!state || state.site !== config.site) throw new Error("Carregue as ofertas do site conectado.");
      const recovered = recoverShopeeFailures(state);
      await closeTab(); state.cleanupPending = false; await save();
      $("#status").textContent = `${recovered} falhas da Shopee voltaram à fila. Clique em Continuar atualização. Os resultados das demais ofertas foram preservados.`;
    });
  } catch (error) { $("#status").textContent = error.message; }
});

$("#retry-affiliate").addEventListener("click", async () => {
  try {
    await navigator.locks.request("comparacel-price-batch", {ifAvailable:true}, async lock => {
      if(!lock)throw new Error("Pause a operação em andamento antes de repetir.");
      state=(await chrome.storage.local.get(storageKey))[storageKey];
      if(!state || state.site!==config.site)throw new Error("Carregue as ofertas do site conectado.");
      const count=recoverAffiliateFailures(state);
      await closeTab();state.cleanupPending=false;await save();
      $("#status").textContent=`${count} falhas de afiliado voltaram à fila. Clique em Continuar atualização.`;
    });
  }catch(error){$("#status").textContent=error.message;}
});
