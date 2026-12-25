/* global chrome */
const $ = selector => document.querySelector(selector);
const storageKey = "priceBatch";
// Amazon prices and links are updated by the site itself through the official API.
const marketplaceNames = {mercadolivre:"Mercado Livre",shopee:"Shopee"};
const allMarketplaces = Object.keys(marketplaceNames);
// Shopee prices are also updated by the site; here it is opt-in, for Pix prices and listings with variations.
const defaultMarketplaces = ["mercadolivre"];
const marketplaceOrigins = {mercadolivre:["https://*.mercadolivre.com.br/*"],shopee:["https://shopee.com.br/*","https://www.shopee.com.br/*"]};
function selectedMarketplaces() { return [...document.querySelectorAll('input[name="marketplace"]:checked')].map(input=>input.value); }
function selectionMatchesQueue() { const selected=selectedMarketplaces();const loaded=state?.marketplaces || allMarketplaces;return selected.length===loaded.length && selected.every(source=>loaded.includes(source)); }
// What each run writes besides price/availability; read live so it can change between runs.
function selectedFields() {
  const checked = new Set([...document.querySelectorAll('input[name="field"]:checked')].map(input => input.value));
  return {specs: checked.has("specs"), image: checked.has("image"), affiliate: checked.has("affiliate")};
}
function runOptions() {
  return {unattended: $("#unattended")?.checked !== false, continuous: $("#continuous")?.checked === true, intervalMin: Number($("#round-interval")?.value) || 30, speed: $("#speed")?.value || "fast"};
}
let config, state, running = false, pauseRequested = false, lastWriteAt = 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Marketplaces block accounts that load product pages back to back; the speed option picks the gap.
const STORE_INTERVALS = {safe: [7000, 15000], fast: [2500, 5000], turbo: [0, 0]};
// Minimum gap between writes; newer servers advertise a shorter one for batch price updates.
let writeGap = 4100;
// Repeated failures in one store mean a block or a layout change, not missing stock.
const MAX_STORE_FAILURES = 3, MAX_STORE_MISSING_PRICES = 5;
const lastOpenAt = {}, storeFailures = {}, storeMissingPrices = {};
for (const source of ["amazon", "mercadolivre", "shopee"]) { storeFailures[source] = 0; storeMissingPrices[source] = 0; }
// Unattended mode: a blocked store rests (5 min doubling up to 1 h) while the others keep going.
const STORE_COOLDOWN = [5 * 60000, 60 * 60000];
const storeCooldownUntil = {}, storeStrikes = {};
function coolStore(source, now = Date.now()) {
  storeStrikes[source] = (storeStrikes[source] || 0) + 1;
  const wait = Math.min(STORE_COOLDOWN[0] * 2 ** (storeStrikes[source] - 1), STORE_COOLDOWN[1]);
  storeCooldownUntil[source] = now + wait;
  return wait;
}
function storeReady(source, now = Date.now()) { return (storeCooldownUntil[source] || 0) <= now; }
// Round-robin between stores so the per-store interval does not serialize the queue;
// within each store, the server order (oldest price first) is kept.
function interleaveByStore(queue) {
  const groups = new Map();
  for (const item of queue) { if (!groups.has(item.source)) groups.set(item.source, []); groups.get(item.source).push(item); }
  const lists = [...groups.values()], output = [];
  for (let index = 0; output.length < queue.length; index++) for (const list of lists) if (index < list.length) output.push(list[index]);
  return output;
}
// Brings the next item of a store that is not resting to the current position.
function pickReadyItem(saved, now = Date.now()) {
  for (let index = saved.index; index < saved.queue.length; index++) {
    if (!storeReady(saved.queue[index].source, now)) continue;
    if (index !== saved.index) { const [item] = saved.queue.splice(index, 1); saved.queue.splice(saved.index, 0, item); }
    return true;
  }
  return false;
}
// Failures that a later pass may solve by itself (block, captcha, slow page).
function transientFailure(result) { return !result.ok && result.transient === true; }
async function paceStore(source) {
  const [min, max] = STORE_INTERVALS[runOptions().speed] || STORE_INTERVALS.fast;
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
	const failed = saved.results.filter((result) => shouldRetry(result));
	const ids = new Set(failed.map((item) => offerKey(item)));
	const processed = saved.queue.slice(0, saved.index);
	const retry = processed.filter((item) => ids.has(offerKey(item)));
	if (!retry.length) return 0;
	const completed = processed.filter((item) => !ids.has(offerKey(item)));
	saved.queue = [...completed, ...retry, ...saved.queue.slice(saved.index)];
	saved.index = completed.length;
	saved.results = saved.results.filter((result) => !ids.has(offerKey(result)));
	return retry.length;
}

// A queue saved by an older version may still hold Amazon offers: resume without them.
function dropRetiredStores(saved) {
  if (!saved || !(saved.queue || []).some(item => !marketplaceNames[item.source]) && (saved.marketplaces || allMarketplaces).every(source => marketplaceNames[source])) return saved;
  const keep = item => Boolean(marketplaceNames[item.source]), done = saved.queue.slice(0, saved.index).filter(keep);
  const current = saved.queue[saved.index], marketplaces = (saved.marketplaces || allMarketplaces).filter(source => marketplaceNames[source]);
  return {...saved, marketplaces: marketplaces.length ? marketplaces : allMarketplaces, queue: [...done, ...saved.queue.slice(saved.index).filter(keep)], index: done.length, results: saved.results.filter(keep), ...(current && !keep(current) ? {cleanupPending: Boolean(saved.tabId)} : {})};
}
function recoverTabFailures(saved) { return recoverFailures(saved, result => !result.ok && isTabBusy(result.error)); }
// Price saved but the link was not renewed (affiliateError), or older results that failed on the link.
function affiliateFailure(result) { return ["amazon", "mercadolivre"].includes(result.source) && (result.ok ? Boolean(result.affiliateError) : /link gerado|afiliado|geração.*link.*Amazon/i.test(result.error || "")); }
function recoverAffiliateFailures(saved) { return recoverFailures(saved, affiliateFailure); }
function recoverShopeeFailures(saved) { return recoverFailures(saved, result => !result.ok && result.source === "shopee"); }
function recoverTransientFailures(saved) { return recoverFailures(saved, transientFailure); }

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
  const timed = (state?.results || []).filter(result => result.ms).slice(-30);
  const average = timed.length ? timed.reduce((sum, result) => sum + result.ms, 0) / timed.length : 0;
  const left = average * (total - completed) / 60000;
  const pace = average ? ` ≈ ${(average / 1000).toFixed(1)} s por oferta; faltam ~${left >= 90 ? `${(left / 60).toFixed(1)} h` : `${Math.ceil(left)} min`}.` : "";
  $("#counts").textContent = `${completed} de ${total} ofertas conferidas; ${updated} atualizadas; ${unavailable} indisponíveis; ${completed - updated - unavailable} para revisão.${pace}`;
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
  $("#marketplaces").disabled=running; $("#fields").disabled=running;
  $("#marketplace-help").textContent=!selected.length ? "Selecione pelo menos um marketplace." : selectionChanged ? "Seleção alterada. Carregue as ofertas selecionadas para iniciar uma nova fila." : `Lojas selecionadas: ${selected.map(source=>marketplaceNames[source]).join(", ")}.`;
  $("#start").disabled = running || !selected.length || selectionChanged || !total || completed >= total && !runOptions().continuous;
  $("#start").textContent = completed || state?.tabId ? "Continuar atualização" : "Iniciar atualização";
  $("#retry-affiliate").disabled = (running || selectionChanged) || !state?.results.some(affiliateFailure);
  $("#retry-shopee").disabled = (running || selectionChanged) || !state?.results.some(result => !result.ok && result.source === "shopee");
  $("#load").disabled = running || !selected.length; $("#pause").disabled = !running;
  $("#skip").hidden = running || !state?.tabId || completed >= total;
  $("#results").replaceChildren();
  for (const result of state?.results || []) {
    const li = document.createElement("li"), link = document.createElement("a");
    link.href = result.pageUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = result.name;
    li.append(link, ` — ${result.ok ? (result.unavailable ? "Oferta marcada como indisponível" : (result.affiliateUpdated ? "Preço e link de afiliado atualizados" : result.affiliateError ? `Preço atualizado; afiliado não renovado (${result.affiliateError})` : "Preço atualizado")) : result.error}`); $("#results").append(li);
  }
}
// The next offer's page loads in a background tab while the current one is saved.
async function closePrefetch() {
  const tabId = state?.prefetch?.tabId;
  if (state) state.prefetch = null;
  if (tabId) await editTab(() => chrome.tabs.remove(tabId)).catch(() => {});
}
async function takePrefetch(item) {
  if (!state.prefetch) return false;
  if (state.prefetch.key !== offerKey(item)) { await closePrefetch(); return false; }
  const tabId = state.prefetch.tabId; state.prefetch = null;
  try { await chrome.tabs.get(tabId); } catch { return false; }
  state.tabId = tabId; await save();
  return true;
}
async function startPrefetch() {
  const next = state.queue[state.index + 1];
  // Shopee needs the active tab; never wait or break the store pacing for a prefetch.
  if (!next || state.prefetch || next.source === "shopee" || !storeReady(next.source)) return;
  const [min] = STORE_INTERVALS[runOptions().speed] || STORE_INTERVALS.fast;
  if ((lastOpenAt[next.source] || 0) + min > Date.now()) return;
  try {
    const tab = await editTab(() => chrome.tabs.create({url: next.pageUrl, active: false}));
    lastOpenAt[next.source] = Date.now();
    state.prefetch = {key: offerKey(next), tabId: tab.id}; await save();
  } catch { /* opened normally later */ }
}
async function closeTab() {
  if (state.tabId) await editTab(() => chrome.tabs.remove(state.tabId)).catch(error => { if (!/no tab with id|invalid tab id/i.test(error.message)) throw error; });
  state.tabId = null;
}
// early: accept a priced read while the page is still loading (ads and images can hold "complete" for many seconds).
async function collect(tabId, {early = false} = {}) {
  const initialTab = await chrome.tabs.get(tabId);
  const shopee = /^https:\/\/(?:www\.)?shopee\.com\.br\//i.test(initialTab.url || "");
  const startedAt = Date.now();
  const deadline = startedAt + 45000;
  let unavailableCapture = null;
  let attempts = 0, previousUrl;
  while (Date.now() < deadline) {
    if (pauseRequested) return null;
    const tab = await chrome.tabs.get(tabId);
    const loading = tab.status !== "complete";
    if (loading && (!early || !/^https:/.test(tab.url || ""))) { await sleep(500); continue; }
    if (!loading && previousUrl !== tab.url) { attempts = 0; previousUrl = tab.url; }
    let data;
    try {
      await chrome.scripting.executeScript({target: {tabId}, files: ["collect.js"]});
      const [result] = await chrome.scripting.executeScript({target: {tabId}, func: () => {
        const name=document.querySelector("#productTitle")?.textContent.trim();
        const availability=[...document.querySelectorAll("#availability, #outOfStock, #availabilityInsideBuyBox_feature_div")].filter(node=>node.getClientRects().length).map(node=>node.textContent).join(" ");
        if(location.hostname.endsWith("amazon.com.br") && /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}(?:\/|$)/i.test(location.pathname) && name && /não disponível|atualmente indisponível|temporariamente indisponível|currently unavailable/i.test(availability)) {
          return {explicitUnavailable:true,capture:{version:1,source:"amazon",pageUrl:location.href,capturedAt:new Date().toISOString(),name:name.slice(0,300),price:null,condition:"standard",brand:"Genérico",description:"",imageUrl:"",specs:[]}};
        }
        // A paused/finished Mercado Livre listing still renders the old price further down the page.
        if(/mercadolivre\.com\.br$/.test(location.hostname)) {
          const title=document.querySelector(".ui-pdp-title, h1")?.textContent.trim();
          const notice=[...document.querySelectorAll(".ui-pdp-message, .andes-message, .ui-pdp-container__row--message, [class*='pdp-message'], [class*='status-message']")].filter(node=>node.getClientRects().length && node.textContent.length<300).map(node=>node.textContent).join(" ");
          if(title && /an[uú]ncio (?:pausado|finalizado)|publica[cç][aã]o (?:pausada|finalizada)|n[aã]o est[aá] mais dispon[ií]vel/i.test(notice)) {
            return {explicitUnavailable:true,capture:{version:1,source:"mercadolivre",pageUrl:location.href,capturedAt:new Date().toISOString(),name:title.slice(0,300),price:null,condition:"standard",brand:"Genérico",description:"",imageUrl:"",specs:[]}};
          }
        }
        try { return {capture: globalThis.collectProduct()}; } catch (error) {
          const name = document.querySelector("#productTitle, .ui-pdp-title, h1")?.textContent.trim();
          // Missing price on an identifiable product page; never synthesize a
          // capture for a challenge, failed navigation or a generic error page.
          const missingPrice = /preço principal|confirmar o preço/.test(error.message);
          const capture = missingPrice && name ? {version: 1, source: location.hostname.includes("shopee") ? "shopee" : location.hostname.includes("amazon") ? "amazon" : "mercadolivre", pageUrl: location.href, capturedAt: new Date().toISOString(), name: name.slice(0,300), price: null, condition: "standard", brand: "Genérico", description: "", imageUrl: "", specs: []} : null;
          const host=location.hostname;
          const listing=/^(?:lista\.mercadolivre\.com\.br)$/.test(host) || host.includes("amazon.com.br") && /^\/(?:s|b|gp\/bestsellers)(?:\/|$)/.test(location.pathname);
          return {error: error.message, unavailableCapture: capture, invalidPage: listing};
        }
      }});
      data = result?.result;
    } catch (error) {
      if (loading && !/verification|captcha|\/login|signin/i.test(tab.url || "")) { await sleep(400); continue; }
      if (/verification|captcha|\/login|signin/i.test(tab.url || "")) error.blocked = true;
      if (error.blocked) throw error;
      if (/frame.*removed|frame.*not found|context.*invalidated|cannot access contents|no frame/i.test(error.message)) { await sleep(500); continue; }
      throw error;
    }
    if (loading) {
      if (data?.capture?.price != null && !data.explicitUnavailable) return data.capture;
      await sleep(400); continue;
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
  await chrome.scripting.executeScript({target: {tabId}, world: "MAIN", files: ["affiliate.js"]});
  const [result] = await chrome.scripting.executeScript({target: {tabId}, world: "MAIN", args: [capture.pageUrl], func: async url => {
    try { return {url: await globalThis.comprarJogoGetAffiliateLink(url)}; }
    catch (error) { return {error: error.message}; }
  }});
  if (!result?.result?.url) {
    const error = new Error(result?.result?.error || "Não foi possível renovar o link de afiliado. Confira o painel na aba aberta e clique em Continuar.");
    error.needsInteraction = true;
    throw error;
  }
  return result.result.url;
}
// Waits while showing a countdown; returns false when a pause was requested.
async function waitFor(ms, label) {
  const until = Date.now() + ms;
  while (Date.now() < until && !pauseRequested) {
    const left = Math.ceil((until - Date.now()) / 1000);
    $("#status").textContent = `${label} Retomando em ${left >= 120 ? `${Math.ceil(left / 60)} min` : `${left} s`}.`;
    await sleep(Math.min(1000, until - Date.now()));
  }
  return !pauseRequested;
}
function storeName(source) { return marketplaceNames[source] || source; }
function roundSummary(saved) {
  const results = saved?.results || [];
  return {finishedAt: Date.now(), checked: results.length, updated: results.filter(result => result.ok && !result.unavailable).length, unavailable: results.filter(result => result.ok && result.unavailable).length, failed: results.filter(result => !result.ok).length};
}
async function loadQueue(marketplaces) {
  const data = await api("GET", null, "?queue=1");
  if (!Array.isArray(data.queue)) throw new Error("O site conectado ainda não suporta a fila. Atualize o servidor Comparacel e tente novamente.");
  return interleaveByStore(data.queue.filter(item => marketplaces.includes(item.source)));
}
// Continuous mode: a finished queue is replaced by a fresh one (oldest prices first).
async function startNextRound(waitMs) {
  const options = runOptions();
  await closePrefetch();
  if (waitMs > 0 && !await waitFor(waitMs, `Rodada ${state.round || 1} concluída: ${roundSummary(state).updated} atualizadas.`)) return false;
  for (let attempt = 0; !pauseRequested; attempt++) {
    try {
      const queue = await loadQueue(state.marketplaces || allMarketplaces);
      const history = [...(state.history || []), {round: state.round || 1, ...roundSummary(state)}].slice(-30);
      state = {site: config.site, marketplaces: state.marketplaces, queue, index: 0, results: [], tabId: null, round: (state.round || 1) + 1, history};
      await save();
      return queue.length > 0 || await waitFor(options.intervalMin * 60000, "Nenhuma oferta na fila.") && startNextRound(0);
    } catch (error) {
      if ([401, 403].includes(error.status)) throw error;
      if (!await waitFor(Math.min(60000 * 2 ** attempt, 15 * 60000), `Não consegui carregar a nova fila (${error.message}).`)) return false;
    }
  }
  return false;
}
async function run() {
  if (running || !state) return;
  if (state.index >= state.queue.length && !runOptions().continuous) return;
  await navigator.locks.request("comparacel-price-batch", {ifAvailable: true}, async lock => {
    if (!lock) { $("#status").textContent = "Já existe uma atualização aberta em outra tela da extensão."; return; }
    running = true; pauseRequested = false; render();
    // Keeps the computer from sleeping while the queue runs (the screen may turn off).
    try { chrome.power?.requestKeepAwake("system"); } catch { /* power API unavailable */ }
    let apiRetries = 0;
    try {
      if (state.cleanupPending) { await closeTab(); state.cleanupPending = false; await save(); }
      if (state.index >= state.queue.length && !await startNextRound(0)) return;
      for (;;) {
      while (state.index < state.queue.length && !pauseRequested) {
        const options = runOptions(), fields = selectedFields();
        // A store resting after a block gives its turn to the others (never while resuming an open tab).
        if (!state.tabId && options.unattended && !pickReadyItem(state)) {
          const wake = Math.min(...state.queue.slice(state.index).map(item => storeCooldownUntil[item.source] || 0));
          if (!await waitFor(Math.max(1000, wake - Date.now()), "Todas as lojas restantes estão em pausa por bloqueio.")) break;
          continue;
        }
        const item = state.queue[state.index], itemStartedAt = Date.now();
        $("#status").textContent = `Conferindo ${item.name} (${storeName(item.source)})…`;
        try {
          if (state.tabId) {
            try { await chrome.tabs.get(state.tabId); } catch { state.tabId = null; }
          }
          if (!state.tabId) await takePrefetch(item);
          if (!state.tabId) { await paceStore(item.source); if (pauseRequested) break; const tab = await editTab(() => chrome.tabs.create({url: item.pageUrl, active: true})); state.tabId = tab.id; await save(); }
          // Resuming keeps the current page so login, checks and variant choices survive.
          const activeTab = await editTab(() => chrome.tabs.update(state.tabId, {active: true}));
          if (activeTab?.windowId !== undefined) await chrome.windows.update(activeTab.windowId, {focused: true}).catch(() => {});
          const capture = await collect(state.tabId, {early: !fields.specs && !fields.image});
          if (!capture || pauseRequested) break;
          if (options.speed !== "safe") await startPrefetch();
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
            error.blocked = true; error.storeWide = true; storeMissingPrices[item.source] = 0; throw error;
          }
          // The link is optional: a failure keeps the saved affiliate and still saves the price.
          let affiliateUrl, affiliateError;
          if (fields.affiliate && capture.price !== null && capture.source === "mercadolivre") {
            try { affiliateUrl = await refreshAffiliate(state.tabId, capture); }
            catch (error) { affiliateError = error.message.replace(/\s*(Confira o painel na aba aberta e clique em Continuar|Nenhum link foi obtido; seguindo para outro candidato)\.?/g, "").trim(); }
          }
          if (pauseRequested) break;
          await sleep(Math.max(0, lastWriteAt + writeGap - Date.now()));
          if (pauseRequested) break;
          lastWriteAt = Date.now();
          const unavailable = capture.price === null;
          const saved=await api("POST", {mode: unavailable ? "unavailable" : "price", batch: true, productId: item.productId, storeId: item.storeId, offerUrl: item.offerUrl, expectedIdentity: item.identity, capture, affiliateUrl, fields: {specs: fields.specs, image: fields.image}});
          if(affiliateUrl && !saved.product?.offers?.some(offer=>offer.storeId===item.storeId && offer.externalId===item.identity && offer.url===affiliateUrl)) {
            const error=new Error("O site não confirmou o novo link de afiliado na oferta salva. É necessário publicar a atualização do servidor antes de retomar o lote.");
            error.serverUnsupported=true;throw error;
          }
          apiRetries = 0; storeStrikes[item.source] = 0;
          state.results.push({...item, ok: true, unavailable, ms: Date.now() - itemStartedAt, affiliateUpdated: Boolean(affiliateUrl), ...(affiliateError ? {affiliateError} : {})});
        } catch (error) {
          if (error.invalidPage) {
            await sleep(Math.max(0, lastWriteAt + writeGap - Date.now()));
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
          const options = runOptions();
          const apiTransient = error.status === 429 || error.status >= 500 || !error.status && /fetch|network|timeout|timed out|abort|json/i.test(error.message) && !error.blocked && !error.readTimeout && !error.needsInteraction;
          // Needs a person (expired key, missing permission, old server): always pause.
          // A busy/slow site (429, 5xx, timeout) is retried below even in attended mode.
          if (error.serverUnsupported || [401, 403].includes(error.status) || !options.unattended && (error.tabBusy || error.blocked || error.needsInteraction)) {
            $("#status").textContent = error.tabBusy ? "Atualização pausada porque o Chrome está ocupado com as abas. Termine de mover as abas e clique em Continuar." : `${error.message} Atualização pausada. Resolva e clique em Continuar.`;
            if ((error.blocked || error.needsInteraction) && state.tabId) await editTab(() => chrome.tabs.update(state.tabId, {active: true})).catch(() => {});
            pauseRequested = true; break;
          }
          // Server busy or connection lost: wait and retry the same offer.
          if (apiTransient && apiRetries < 8) {
            // The server lock clears in seconds; a timeout means the site is slow, so back off more.
            const wait = error.status === 429 ? Math.min(3000 * 2 ** apiRetries++, 60000) : Math.min(15000 * 2 ** apiRetries++, 10 * 60000);
            if (!await waitFor(wait, `Falha temporária ao falar com o site (${error.message}).`)) break;
            continue;
          }
          if (error.tabBusy) { if (!await waitFor(15000, "O Chrome está ocupado com as abas.")) break; continue; }
          apiRetries = 0;
          let storeWide = error.storeWide || error.blocked && !error.needsInteraction;
          if (error.readTimeout && ++storeFailures[item.source] >= MAX_STORE_FAILURES) {
            storeFailures[item.source] = 0;
            if (!options.unattended) {
              $("#status").textContent = `${MAX_STORE_FAILURES} anúncios seguidos desta loja não carregaram. Pode ser bloqueio temporário ou mudança de layout. Atualização pausada; confira a aba aberta e clique em Continuar.`;
              if (state.tabId) await editTab(() => chrome.tabs.update(state.tabId, {active: true})).catch(() => {});
              pauseRequested = true; break;
            }
            storeWide = true;
          }
          const transient = Boolean(error.blocked || error.needsInteraction || error.readTimeout || apiTransient);
          state.results.push({...item, ok: false, transient, error: error.readTimeout ? `${error.message} Oferta mantida.` : error.message});
          if (storeWide && options.unattended) {
            const wait = coolStore(item.source);
            $("#status").textContent = `${storeName(item.source)} pausada por ${Math.round(wait / 60000)} min (${error.message}). Seguindo com as outras lojas.`;
          }
          }
        }
        state.index++; state.cleanupPending = true; await save(); await closeTab(); state.cleanupPending = false; await save();
      }
      if (pauseRequested) break;
      const options = runOptions();
      if (!options.continuous) break;
      // Offers that failed by block/slow page get one more pass before the next round.
      if (!state.retriedTransient && recoverTransientFailures(state)) { state.retriedTransient = true; await save(); continue; }
      if (!await startNextRound(options.intervalMin * 60000)) break;
      }
      if (!pauseRequested) $("#status").textContent = "Atualização concluída. Confira as pendências abaixo.";
      else if ($("#status").textContent.startsWith("Pausando")) $("#status").textContent = "Atualização pausada. Clique em Continuar quando desejar.";
    } catch (error) { $("#status").textContent = error.tabBusy ? "O Chrome está ocupado com as abas. Termine de mover as abas e clique em Continuar para retomar." : `${error.message} Clique em Continuar para tentar novamente.`; }
    finally { running = false; await closePrefetch().catch(() => {}); try { chrome.power?.releaseKeepAwake(); } catch { /* power API unavailable */ } await save(); }
  });
}
$("#list-filter").addEventListener("change", render);
async function savePreferences() {
  const options = runOptions();
  await chrome.storage.local.set({batchFields: selectedFields(), batchOptions: options});
  render();
}
$("#fields").addEventListener("change", savePreferences);
$("#run-options").addEventListener("change", savePreferences);
$("#marketplaces").addEventListener("change",async()=>{
  render();
  await chrome.storage.local.set({batchMarketplaces:selectedMarketplaces()});
});
$("#load").addEventListener("click", async () => {
  $("#load").disabled = true;
  try {
    const marketplaces=selectedMarketplaces();
    if(!marketplaces.length)throw new Error("Selecione pelo menos um marketplace.");
    const queue = await loadQueue(marketplaces);
    await navigator.locks.request("comparacel-price-batch", {ifAvailable: true}, async lock => {
      if (!lock) throw new Error("Já existe uma atualização em andamento em outra tela.");
      if (state) { await closeTab(); await closePrefetch(); }
      state = {site: config.site, marketplaces, queue, index: 0, results: [], tabId: null, round: 1, history: state?.history || []}; await save();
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
    const fields = selectedFields(), linked = (state?.marketplaces || allMarketplaces).includes("mercadolivre");
    const support = (await api("GET", null, "?capabilities=1").catch(() => ({}))).capabilities || {};
    writeGap = Number(support.batchMinIntervalMs) > 0 ? Number(support.batchMinIntervalMs) + 100 : 4100;
    if (fields.affiliate && linked && support.batchAffiliateRefresh !== true) throw new Error("O site conectado ainda não suporta salvar os novos afiliados em lote. Publique a atualização do servidor Comparacel ou desmarque Link de afiliado. Nenhuma oferta foi processada.");
    // Older servers ignore the field choices (they always refresh the specs and never the image).
    if (fields.image && support.batchFields !== true) throw new Error("O site conectado ainda não suporta atualizar a imagem em lote. Publique a atualização do servidor Comparacel ou desmarque Imagem. Nenhuma oferta foi processada.");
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
  config = await chrome.storage.local.get(["site", "key", "batchMarketplaces", "batchFields", "batchOptions"]);
  // Default: price only; the affiliate link, specs and image change only when chosen.
  const fields = config.batchFields || {specs: false, image: false, affiliate: false};
  for (const input of document.querySelectorAll('input[name="field"]')) if (input.value !== "price") input.checked = fields[input.value] === true;
  const options = config.batchOptions || {};
  if (typeof options.unattended === "boolean") $("#unattended").checked = options.unattended;
  if (typeof options.continuous === "boolean") $("#continuous").checked = options.continuous;
  if (options.intervalMin) $("#round-interval").value = String(options.intervalMin);
  if (options.speed) $("#speed").value = options.speed;
  if (!config.site || !config.key) return;
  const saved = (await chrome.storage.local.get(storageKey))[storageKey];
  state = dropRetiredStores(saved?.site === config.site ? saved : null);
  const selected=state?.marketplaces || config.batchMarketplaces?.filter(source=>allMarketplaces.includes(source)) || defaultMarketplaces;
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
