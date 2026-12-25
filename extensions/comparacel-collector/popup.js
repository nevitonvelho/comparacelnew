const installedVersion=chrome.runtime.getManifest?.().version;if(installedVersion){const badge=document.querySelector('.header-badge');if(badge)badge.textContent='Extensão · '+installedVersion;}
/* global chrome */
let captured;
let capturedTabId;
const status = document.querySelector("#status");
const collect = document.querySelector("#collect");
const site=document.querySelector("#site"),key=document.querySelector("#key");
const connectionStatus=document.querySelector("#connection-status");
let connected=false;
let draftKey;
let restoredDraft=false;
let pendingCategory;
let manualCategory="";
let detectedCategory=null;
// Only explicit out-of-stock text may disable a linked offer without a click.
let explicitUnavailable=false;
// Used/refurbished or international main offer: prices must not be saved.
let captureWarning="";
let confirmedCategory="";
// Publication: new products follow the last choice; existing ones change only when touched.
let publishNew=true;
let publishTouched=false;
void chrome.storage.local.get("publishNew").then(saved=>{if(typeof saved.publishNew==="boolean"){publishNew=saved.publishNew;if(!productSelect.value)document.querySelector("#publish").checked=publishNew;}});
function siteOrigin() {
  const url=new URL(site.value.trim());
  if(url.username || url.password || (url.protocol!=="https:" && !(url.protocol==="http:" && url.hostname==="localhost")))throw new Error("Use o endereço https do Comparacel ou http://localhost:3000.");
  return url.origin;
}
async function api(method,body,query="") {
  if(!/^ccx_[a-f0-9]{64}$/.test(key.value.trim()))throw new Error("Gere uma chave de conexão na importação do painel.");
  let response;
  try {response=await fetch(`${siteOrigin()}/api/extension/import${query}`,{method,headers:{Authorization:`Bearer ${key.value.trim()}`,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(method==="GET"?15000:70000)});}
  catch(error){throw new Error(error.name==="TimeoutError"?"O site demorou para responder. Confira se o servidor está ligado e tente novamente.":"Não foi possível acessar o Comparacel. Confira o endereço, a permissão da extensão e se o servidor está ligado.");}
  const data=await response.json().catch(()=>{throw new Error(`O site respondeu HTTP ${response.status} sem a resposta esperada. Reinicie o servidor e confira o endereço.`);});
  if(!response.ok) {
    if(body?.mode==="unavailable" && data.error==="Operação inválida.")throw new Error(`O Comparacel em ${siteOrigin()} ainda está usando a API anterior. Atualize esse site/servidor para aceitar ofertas indisponíveis e tente novamente. Seus campos foram mantidos.`);
    throw Object.assign(new Error(data.error || "Falha ao importar."),{code:data.code,expectedCategory:data.expectedCategory});
  }
  return data;
}
async function categories() {
  const data=await api("GET");const select=document.querySelector("#category");select.replaceChildren();
  // No last-used default: a stale category would file a new product in the wrong showcase.
  const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Escolha a categoria…";select.append(placeholder);
  for(const category of data.categories){const option=document.createElement("option");option.value=category.id;option.textContent=category.name;select.append(option);}
  select.value="";
  if(pendingCategory && data.categories.some(category=>category.id===pendingCategory))select.value=pendingCategory;
  if(!productSelect.value)manualCategory=select.value;
  connected=true;
  if(captured && !restoredDraft)await identifyProduct();
}
async function initializePopup() {
  const config=await chrome.storage.local.get(["site","key","comparacel:automation-progress"]);
  site.value=config.site || "http://localhost:3000";key.value=config.key || "";
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(tab?.id && tab.url) {
    const url=new URL(tab.url);
    draftKey=`productDraft:${tab.id}:${url.origin}${url.pathname}`;
    const saved=(await chrome.storage.local.get(draftKey))[draftKey];
    // The path ignores variant/seller parameters (wid, pdp_filters, seller_id): restore only the same address.
    const samePage=saved?.capture?.pageUrl?.split("#")[0]===tab.url.split("#")[0];
    if(saved?.capture && !samePage)void chrome.storage.local.remove(draftKey);
    if(saved?.capture && samePage && saved.site===site.value && Date.now()-saved.savedAt<7*86400000) {
      captured=saved.capture;capturedTabId=tab.id;matchedProduct=saved.matchedProduct;
      for(const product of saved.products || [])products.set(product.id,product);
      showCapture();renderProducts(saved.selected);
      document.querySelector("#search").value=saved.search || "";
      document.querySelector("#affiliate").value=saved.affiliate || "";
      document.querySelector("#search-controls").open=Boolean(saved.searchOpen);
      document.querySelector("#match-status").textContent=saved.matchStatus || "";
      status.textContent=saved.status || "";
      restoredDraft=true;
      pendingCategory=saved.category;manualCategory=saved.category||"";detectedCategory=saved.detectedCategory||null;captureWarning=saved.captureWarning||"";
    }
  }
  if(config.key)try{connectionStatus.textContent="Conectando…";await categories();connectionStatus.textContent="Conectado.";document.querySelector("#connection").open=false;}catch(error){connectionStatus.textContent=error.message;document.querySelector("#connection").open=true;}
  else document.querySelector("#connection").open=true;
  if(!restoredDraft && config['comparacel:automation-progress']?.status!=='running')collect.click();
  else if(!restoredDraft)status.textContent='A automação continua na aba própria. Abra o anúncio desejado e clique em Coletar página aberta para iniciar uma coleta manual.';
  else if(!products.size && connected)void identifyProduct().catch(error=>{status.textContent=error.message;});
}
for(const field of [site,key])field.addEventListener("input",()=>{connected=false;++lookupVersion;matchedProduct=null;products.clear();renderProducts();document.querySelector("#category").replaceChildren();});
document.querySelector("#connect").addEventListener("click",async()=>{
  const button=document.querySelector("#connect");
  if(button.disabled)return;
  button.disabled=true;button.textContent="Conectando…";connectionStatus.textContent="Verificando a conexão e carregando categorias…";connected=false;
  try {
    const origin=siteOrigin();
    // Permission is requested only for the site explicitly configured by the user.
    if(origin.startsWith("https:") && !await chrome.permissions.request({origins:[`${origin}/*`]}))throw new Error("Permita o acesso ao seu Comparacel para conectar.");
    await categories();await chrome.storage.local.set({site:origin,key:key.value.trim()});
    connectionStatus.textContent="Conectado. Categorias carregadas.";
    status.textContent=products.size?"Confira o produto identificado e escolha a ação desejada.":"Conectado. Escolha a categoria, cole o link de afiliado e importe.";document.querySelector("#connection").open=false;
  }catch(error){connectionStatus.textContent=error.message;document.querySelector("#connection").open=true;}
  finally{button.disabled=false;button.textContent="Conectar e carregar categorias";}
});
collect.addEventListener("click", async () => {
  collect.disabled = true;captured = undefined;document.querySelector("#preview").hidden = true;
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const url=new URL(tab?.url || "about:blank");
    if (!tab?.id || url.protocol!=="https:" || !["mercadolivre.com.br","www.mercadolivre.com.br","produto.mercadolivre.com.br","lista.mercadolivre.com.br","amazon.com.br","www.amazon.com.br","shopee.com.br","www.shopee.com.br"].includes(url.hostname)) throw new Error("Abra um produto no Mercado Livre, Amazon ou Shopee e tente novamente.");
    // Bind the manual draft to this exact tab/page, independently of automation focus.
    capturedTabId=tab.id;
    draftKey=`productDraft:${tab.id}:${url.origin}${url.pathname}`;
    if((url.hostname.includes("amazon") && url.pathname === "/s") || url.hostname === "lista.mercadolivre.com.br" || (url.hostname.includes("mercadolivre") && !/MLB(?:U|-)?\d+/i.test(url.pathname))) {
      await chrome.scripting.insertCSS({target:{tabId:tab.id},files:["listing.css"]});
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["listing.js"]});
      status.textContent="Os resultados da busca mostram as marcações do Comparacel. Abra o anúncio desejado e clique na extensão para adicionar ou atualizar a oferta. Se as marcações não aparecerem, recarregue esta página após atualizar a extensão.";
      return;
    }
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:["collect.js"]});
    const [result] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{try{if(/(^|\.)amazon\.com\.br$/.test(location.hostname))return {data:globalThis.collectProduct({priceOptional:true})};await globalThis.prepareProductCollection();return {data:globalThis.collectProduct()};}catch(error){const explicit=/sem estoque|indispon[ií]vel|esgotad/i.test(error.message);if(/preço principal|confirmar o preço/.test(error.message)) {
      const name=document.querySelector("#productTitle, .ui-pdp-title, h1")?.textContent.trim();
      if(name)return {data:{version:1,source:location.hostname.includes("shopee")?"shopee":location.hostname.includes("amazon")?"amazon":"mercadolivre",pageUrl:location.href,capturedAt:new Date().toISOString(),name:name.slice(0,300),price:null,condition:"standard",brand:"Genérico",description:"",imageUrl:"",specs:[]},explicit};
    }
    return {error:error.message};}}});
    if (!result?.result?.data) {
      // A failed read must not leave an older capture or draft for this page.
      captured=null;document.querySelector("#preview").hidden=true;if(draftKey)void chrome.storage.local.remove(draftKey);
      throw new Error(result?.result?.error || "Não foi possível ler a página.");
    }
    captured = result.result.data;explicitUnavailable=Boolean(result.result.explicit);
    captureWarning=await offerWarning(tab.id).catch(()=>"");
    // The API only confirms new products sold in Brazil; never send this page's price in that case.
    if(apiPriced() && captureWarning){captured.price=null;captureWarning="";}
    showCapture();
    document.querySelector("#affiliate").value="";document.querySelector("#edit").hidden=true;
    document.querySelector("#preview").hidden = false;status.textContent = apiPriced()?"Escolha a categoria e importe. O preço e o link da Amazon são preenchidos pelo site.":captured.source==="shopee" && captured.price!==null?"Confira o link de afiliado, escolha a categoria e importe.":"Cole o link de afiliado, escolha a categoria e importe.";
    matchedProduct=null;products.clear();renderProducts();
    document.querySelector("#search").value="";
    restoredDraft=false;pendingCategory=undefined;manualCategory="";detectedCategory=null;confirmedCategory="";publishTouched=false;document.querySelector("#category").value="";renderActions();persistDraft();
    if(connected)await identifyProduct();
    else document.querySelector("#match-status").textContent="Conecte para verificar se este produto já foi importado.";
  } catch(error) {status.textContent = error.message;}
  finally {collect.disabled = false;persistDraft();}
});
const productSelect=document.querySelector("#product");
const products=new Map();
// Amazon: price and affiliate link are filled in by the site through the official API.
function apiPriced(){return captured?.source==="amazon";}
let matchedProduct=null;
let lookupVersion=0;
let saving=false;
function renderProducts(selected=matchedProduct?.id || "") {
  productSelect.replaceChildren();
  if(!matchedProduct){const option=document.createElement("option");option.value="";option.textContent="Importar como produto novo";productSelect.append(option);}
  for(const product of products.values()) {
    const option=document.createElement("option");option.value=product.id;option.textContent=`${product.name} (${product.category})`;productSelect.append(option);
  }
  productSelect.value=selected;
  renderActions();
}
function savedAffiliateForSource(product) {
  const page=captured?.pageUrl || "";
  const shopee=page.match(/\/product\/(\d+)\/(\d+)/) ?? page.match(/-i\.(\d+)\.(\d+)/);
  const identity=captured?.source==="shopee" && shopee ? `SHP${shopee[1]}-${shopee[2]}` : captured?.source==="amazon" ? page.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i)?.[1].toUpperCase() : page.replaceAll("-", "").match(/MLB\d+/i)?.[0].toUpperCase();
  if(captured?.source==="mercadolivre") {
    const url=new URL(page);
    const item=url.pathname.match(/^\/MLB-(\d+)(?:-|\/|$)/)?.[1];
    const selected=url.searchParams.get("pdp_filters")?.match(/(?:^|[|,])item_id:(MLB\d+)(?:$|[|,])/i)?.[1] || url.searchParams.get("wid") || new URLSearchParams(url.hash.slice(1)).get("wid");
    const itemIdentity=item ? `item-MLB${item}` : selected && /^MLB\d+$/.test(selected) ? `item-${selected}` : null;
    if(itemIdentity)return product?.offers?.find(offer=>offer.externalId===itemIdentity || offer.url===page);
  }
  return product?.offers?.find(offer=>identity && (offer.externalId?.replace(/^item-/, "")===identity || offer.url===page || offer.url.replaceAll("-", "").includes(identity)));
}
const brl=value=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(value);
const nameWords=value=>(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/(\d+)\s+(gb|tb|mb|l|v|w|pol)\b/g,"$1$2").match(/[a-z0-9]+/g) || [];
// Words of the catalog name absent from the collected title are where
// near-identical entries usually differ (system, edition, capacity, color).
function highlightedName(name) {
  const page=new Set(nameWords(captured?.name));
  const fragment=document.createDocumentFragment();
  for(const part of name.split(/(\s+)/)) {
    const words=nameWords(part);
    if(words.length && words.some(word=>!page.has(word))) {const mark=document.createElement("mark");mark.textContent=part;fragment.append(mark);}
    else fragment.append(part);
  }
  return fragment;
}
function productCard(product) {
  const value=product?.id || "";
  const card=document.createElement("button");card.type="button";card.className="product-card secondary";card.dataset.value=value;
  card.setAttribute("role","radio");
  const selected=productSelect.value===value;card.setAttribute("aria-checked",String(selected));card.tabIndex=selected?0:-1;
  if(!product) {
    const icon=document.createElement("span");icon.className="product-thumb product-thumb-new";icon.textContent="+";
    const body=document.createElement("span");body.className="product-body";
    const title=document.createElement("strong");title.textContent="Importar como produto novo";
    const meta=document.createElement("small");meta.textContent="Nenhuma das fichas abaixo é o mesmo modelo";
    body.append(title,meta);card.append(icon,body);return card;
  }
  const thumb=document.createElement(product.imageUrl?"img":"span");thumb.className="product-thumb";
  if(product.imageUrl){thumb.src=product.imageUrl;thumb.alt="";thumb.loading="lazy";thumb.referrerPolicy="no-referrer";}
  const body=document.createElement("span");body.className="product-body";
  const title=document.createElement("strong");title.append(highlightedName(product.name));
  const prices=product.offers.filter(offer=>offer.price!=null && offer.available!==false).map(offer=>offer.price);
  const meta=document.createElement("small");
  meta.textContent=[product.category,`${product.offers.length} oferta(s)`,prices.length?`a partir de ${brl(Math.min(...prices))}`:null,product.isActive===false?"não publicado":null,product.id===matchedProduct?.id?"anúncio já vinculado":null].filter(Boolean).join(" · ");
  body.append(title,meta);
  if(product.specs?.length) {
    const specs=document.createElement("span");specs.className="product-specs";
    for(const spec of product.specs){const chip=document.createElement("span");chip.textContent=`${spec.name}: ${spec.value}`;specs.append(chip);}
    body.append(specs);
  }
  const id=document.createElement("small");id.className="product-id";id.textContent=product.id;body.append(id);
  card.append(thumb,body);return card;
}
function renderProductCards() {
  const list=document.querySelector("#product-cards");
  list.replaceChildren(...[...productSelect.options].map(option=>productCard(option.value?products.get(option.value):null)));
}
document.querySelector("#product-cards").addEventListener("click",event=>{
  const card=event.target.closest(".product-card");
  if(!card || card.disabled || productSelect.value===card.dataset.value)return;
  productSelect.value=card.dataset.value;productSelect.dispatchEvent(new Event("change"));
  document.querySelector(`.product-card[data-value="${CSS.escape(card.dataset.value)}"]`)?.focus();
});
document.querySelector("#product-cards").addEventListener("keydown",event=>{
  if(!["ArrowDown","ArrowUp","ArrowRight","ArrowLeft"].includes(event.key))return;
  const cards=[...document.querySelectorAll(".product-card")];const index=cards.indexOf(document.activeElement);
  if(index<0)return;
  event.preventDefault();
  const next=cards[(index+(event.key==="ArrowDown" || event.key==="ArrowRight"?1:-1)+cards.length)%cards.length];
  next.click();
});
const categoryName=id=>[...document.querySelector("#category").options].find(option=>option.value===id)?.textContent || id;
// The title's category: the reference the server also checks when importing.
const categoryExists=id=>Boolean(id) && [...document.querySelector("#category").options].some(option=>option.value===id);
const titleCategory=()=>{const id=detectedCategory?.source?.startsWith("title") ? detectedCategory.category : detectedCategory?.conflict?.[0];return categoryExists(id)?id:null;};
function renderCategoryHint(product) {
  const hint=document.querySelector("#category-hint");const importButton=document.querySelector("#import");
  const chosen=document.querySelector("#category").value;const expected=titleCategory();
  hint.className="";hint.textContent="";importButton.textContent="Importar produto novo";
  if(product || !captured)return;
  if(!chosen)importButton.disabled=true;
  if(chosen && expected && chosen!==expected) {
    hint.className="category-warning";
    hint.textContent=`Atenção: o título indica ${categoryName(expected)}, mas está selecionado ${categoryName(chosen)}. Confira antes de importar.`;
    if(confirmedCategory===chosen)importButton.textContent=`Importar mesmo assim em ${categoryName(chosen)}`;
  } else if(detectedCategory?.conflict && detectedCategory.conflict.every(categoryExists)) {
    hint.className="category-warning";
    hint.textContent=`O título indica ${categoryName(detectedCategory.conflict[0])}, mas as fichas semelhantes estão em ${categoryName(detectedCategory.conflict[1])}. Escolha a categoria correta.`;
  } else if(detectedCategory?.category && chosen===detectedCategory.category) {
    hint.className="category-ok";
    hint.textContent=detectedCategory.source==="title-and-related"?"Identificada pelo título e confirmada pelas fichas semelhantes.":detectedCategory.source==="title"?"Identificada pelo título do anúncio.":"Identificada pelas fichas semelhantes do catálogo. Confira.";
  } else if(!chosen) {
    hint.className="category-warning";
    hint.textContent="Não foi possível identificar a categoria automaticamente. Escolha a categoria correta.";
  }
}
function renderPublish(product) {
  const toggle=document.querySelector("#publish");const help=document.querySelector("#publish-help");
  const known=!product || typeof product.isActive==="boolean";
  toggle.closest(".switch-row").hidden=!captured || !known;
  if(!publishTouched)toggle.checked=product ? product.isActive===true : publishNew;
  help.textContent=!product ? (toggle.checked?"O produto fica ativo no site logo após importar.":"O produto será salvo sem publicação; ative depois no painel.")
    : publishTouched && toggle.checked!==product.isActive ? (toggle.checked?"Será publicado ao salvar.":"Será retirado da vitrine ao salvar.")
    : toggle.checked ? "Já publicado. Desligue para retirar da vitrine ao salvar." : "Não publicado. Ligue para publicar ao salvar.";
}
document.querySelector("#publish").addEventListener("change",event=>{
  publishTouched=true;
  if(!productSelect.value){publishNew=event.target.checked;void chrome.storage.local.set({publishNew});}
  renderActions();
});
// Older API versions return /admin?produto=, which the public site redirects to its home.
function adminEditUrl(editPath,origin) {
  const legacy=String(editPath || "").match(/^\/admin\?produto=([^&#]+)/);
  if(legacy && /^https:\/\/(?:www\.)?comparacel\.com\.br$/.test(origin))return `https://gerencia.comparacel.com.br/painel/produtos/${legacy[1]}`;
  return new URL(editPath,origin).href.replace(/\/painel\/painel\//,"/painel/");
}
async function offerWarning(tabId) {
  if(captured?.source==="shopee")return "";
  await chrome.scripting.executeScript({target:{tabId},files:["discovery-core.js","discovery-reader.js"]});
  const [result]=await chrome.scripting.executeScript({target:{tabId},func:()=>{try{return {condition:globalThis.comparacelReadCondition(),shipping:globalThis.comparacelReadShippingOrigin()};}catch{return null;}}});
  const safety=result?.result;
  return safety?.condition==="used"?"A oferta principal desta página é de produto usado ou recondicionado. Para não publicar esse preço, importar e salvar estão bloqueados."
    : safety?.shipping==="international"?"A oferta principal desta página tem envio internacional; o preço não inclui impostos de importação. Importar e salvar estão bloqueados.":"";
}
function renderActions() {
  const product=products.get(productSelect.value);
  renderProductCards();
  const exact=product && product.id===matchedProduct?.id;
  document.querySelector("#import").hidden=Boolean(product);
  document.querySelector("#mark-unavailable").hidden=!(product && (exact || savedAffiliateForSource(product)));
  for(const id of ["import","update-price","update-full","save-offer"])document.querySelector(`#${id}`).disabled=captured?.price==null && !apiPriced();
  document.querySelector("#update-price").hidden=!(product && savedAffiliateForSource(product));
  document.querySelector("#update-full").hidden=!product;
  document.querySelector("#save-offer").hidden=!product;
  document.querySelector("#save-offer").textContent=(exact || savedAffiliateForSource(product)) ? "Atualizar este anúncio e afiliado" : "Adicionar outra oferta a este produto";
  document.querySelector("#update-help").hidden=!product;
  document.querySelector("#category").disabled=Boolean(product);
  document.querySelector("#reject-product").hidden=!product || Boolean(matchedProduct);
  if(!product && manualCategory)document.querySelector("#category").value=manualCategory;
  renderCategoryHint(product);
  renderPublish(product);
  if(captureWarning) {
    for(const id of ["import","update-price","update-full","save-offer"])document.querySelector(`#${id}`).disabled=true;
    if(!status.textContent.includes(captureWarning))status.textContent=captureWarning;
  }
  document.querySelector("#search-controls").hidden=Boolean(matchedProduct);
  const offerList=document.querySelector("#existing-offers");
  offerList.replaceChildren();
  if(product) {
    const heading=document.createElement("strong");heading.textContent=`${product.offers.length} oferta(s) cadastrada(s)`;offerList.append(heading);
    for(const offer of [...product.offers].sort((a,b)=>(a.price ?? Infinity)-(b.price ?? Infinity))) {
      const row=document.createElement("p");
      const link=document.createElement("a");link.href=offer.url;link.target="_blank";link.rel="noopener noreferrer";
      link.textContent=`${/shopee|shope\.ee|shp\.ee/i.test(offer.url)?"Shopee":/amazon|amzn/i.test(offer.url)?"Amazon":"Mercado Livre"} · ${offer.price===null?"Consultar preço":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(offer.price)}`;
      row.append(link);offerList.append(row);
    }
  }
  const affiliate=document.querySelector("#affiliate");
  affiliate.placeholder=(exact || savedAffiliateForSource(product))?"Deixe vazio para manter o afiliado cadastrado":"Cole seu link de afiliado desta loja";
  if(captured?.price==null && !apiPriced() && product && status.textContent==="Cole o link de afiliado, escolha a categoria e importe.")status.textContent="Preço não disponível. Confira se a ficha selecionada corresponde ao anúncio e use Marcar oferta como indisponível.";
  const edit=document.querySelector("#edit");edit.hidden=!product;
  if(product)document.querySelector("#category").value=product.category;
  if(product)edit.href=adminEditUrl(product.editPath,siteOrigin());
}
productSelect.addEventListener("change",()=>{publishTouched=false;renderActions();persistDraft();});
 document.querySelector('#category').addEventListener('change',()=>{if(!productSelect.value)manualCategory=document.querySelector('#category').value;renderActions();});
 document.querySelector('#reject-product').addEventListener('click',()=>{
  if(matchedProduct)return;
  ++lookupVersion;
  productSelect.value='';renderActions();
  document.querySelector('#match-status').textContent='Correspondência recusada. Escolha a categoria para importar este anúncio como produto novo, ou busque outra ficha.';
  document.querySelector('#search-controls').open=true;
  status.textContent=apiPriced()?'Novo produto: confira a categoria antes de importar.':'Novo produto: confira a categoria e o link de afiliado antes de importar.';
  persistDraft();
 });
async function identifyProduct() {
  const version=++lookupVersion;const snapshot=captured;
  document.querySelector("#match-status").textContent="Verificando se este anúncio já está cadastrado…";
  const data=await api("GET",undefined,`?${new URLSearchParams({pageUrl:snapshot.pageUrl,source:snapshot.source,name:snapshot.name})}`);
  if(version!==lookupVersion || snapshot!==captured)return;
  // Older site versions may identify linked ads but omit automatic suggestions.
  // Search the explicit model automatically instead of reporting a false absence.
  if(!data.product && !Array.isArray(data.suggestions)) {
    const tokens=snapshot.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[a-z0-9]+/g) || [];
    const model=tokens.find(word=>/[a-z]/.test(word) && /\d/.test(word) && !/^(?:\d+(?:gb|tb|mb|kg|l|v|w|pol)|4k|8k|5g|4g|3g)$/.test(word));
    if(model) {
      const fallback=await api("GET",undefined,`?${new URLSearchParams({q:model.replace(/^un\d{2}([a-z]\d{4}[a-z])[a-z0-9]*$/, "$1")})}`);
      if(version!==lookupVersion || snapshot!==captured)return;
      data.suggestions=fallback.products || [];
    } else {
      document.querySelector("#match-status").textContent="O site conectado ainda não oferece identificação automática entre lojas. Atualize/reinicie o Comparacel para verificar este produto.";
      return;
    }
  }
  matchedProduct=data.product;products.clear();
  if(matchedProduct)products.set(matchedProduct.id,matchedProduct);
  for(const product of data.suggestions || [])products.set(product.id,product);
  const suggested=(data.suggestions || [])[0];
  detectedCategory=data.detectedCategory || null;
  const select=document.querySelector("#category");
  if(!manualCategory && detectedCategory?.category && [...select.options].some(option=>option.value===detectedCategory.category))manualCategory=detectedCategory.category;
  renderProducts(matchedProduct?.id || "");
  if(!document.querySelector("#search").value)document.querySelector("#search").value=snapshot.name;
  document.querySelector("#search-controls").open=false;
  document.querySelector("#match-status").textContent=matchedProduct?`Já cadastrado: ${matchedProduct.name}. Escolha o que deseja atualizar.`:suggested?`Sugestão para conferir: ${suggested.name}. Nenhuma sugestão foi selecionada automaticamente. Mantenha Importar como produto novo e escolha a categoria, ou selecione uma ficha somente se for o mesmo modelo.`:"Nenhum produto equivalente encontrado automaticamente. Você pode importar um novo produto ou abrir a busca abaixo.";
  persistDraft();
  // An already linked listing keeps its saved affiliate link.
  if(snapshot.source==="shopee" && snapshot.price!==null && !savedAffiliateForSource(matchedProduct))void fillShopeeAffiliate();
  // Only an exact linked announcement with explicit out-of-stock text is disabled
  // automatically; a price that has not loaded yet is no evidence.
  if(snapshot.price===null && !apiPriced() && matchedProduct && snapshot===captured && version===lookupVersion) {
    if(explicitUnavailable)await saveProduct("unavailable");
    else status.textContent="Preço não encontrado na página. Se ela ainda estava carregando, clique em Coletar página aberta de novo; se o produto estiver mesmo indisponível, use Marcar oferta como indisponível.";
  }
}
// The site asks the official Shopee API; without an answer the link is pasted by hand as before.
async function fillShopeeAffiliate(replace=false) {
  const snapshot=captured,field=document.querySelector("#affiliate"),help=document.querySelector("#shopee-help");
  const typed=field.value;
  if(snapshot?.source!=="shopee" || (typed.trim() && !replace))return;
  help.textContent="Buscando o link de afiliado na Shopee…";
  let message;
  try {
    if(!connected)throw new Error("Conecte a extensão primeiro.");
    const data=await api("GET",undefined,`?${new URLSearchParams({shopeeAffiliate:snapshot.pageUrl})}`);
    if(snapshot!==captured)return;
    if(data.affiliateUrl===undefined)throw new Error("O site conectado ainda não busca o link da Shopee.");
    if(data.affiliateUrl===null)throw new Error("A Shopee não oferece link de afiliado para este anúncio pela API.");
    if(!/^https:\/\/s\.shopee\.com\.br\/[A-Za-z0-9_-]+\/?$/.test(data.affiliateUrl))throw new Error("A Shopee devolveu um link inesperado.");
    // Never overwrite what was typed while waiting.
    if(field.value!==typed)message="Mantido o link que você digitou.";
    else {field.value=data.affiliateUrl;message="Link de afiliado obtido pela API da Shopee.";}
  }catch(error){if(snapshot!==captured)return;message=`${error.message} Cole o link de afiliado.`;}
  help.textContent=message;persistDraft();
}
async function searchProducts() {
  if(saving)return;
  const button=document.querySelector("#search-button");button.disabled=true;
  const searchStatus=document.querySelector("#search-status");searchStatus.textContent="Buscando produtos cadastrados…";
  try {
    if(!connected)throw new Error("Conecte a extensão primeiro.");
    let query=document.querySelector("#search").value.trim();
    if(query.startsWith("http")) {const url=new URL(query);query=url.searchParams.get("produto") || url.pathname.match(/\/produto\/([^/]+)/)?.[1] || query;}
    if(query.length<2)throw new Error("Digite pelo menos dois caracteres do nome ou modelo.");
    const snapshot=captured;const version=lookupVersion;
    let data=await api("GET",undefined,`?${new URLSearchParams({q:query})}`);
    if(!Array.isArray(data.products))throw new Error("O site conectado precisa ser atualizado/reiniciado para oferecer a busca de produtos.");
    if(!data.products.length) {
      const tokens=query.toLowerCase().match(/[a-z0-9]+/g) || [];
      const model=tokens.find(word=>/[a-z]/.test(word) && /\d/.test(word) && !/^(?:\d+(?:gb|tb|mb|kg|l|v|w|pol)|4k|8k|5g|4g|3g)$/.test(word));
      if(model && model!==query.toLowerCase())data=await api("GET",undefined,`?${new URLSearchParams({q:model.replace(/^un\d{2}([a-z]\d{4}[a-z])[a-z0-9]*$/, "$1")})}`);
    }
    if(!Array.isArray(data.products))throw new Error("A busca do site não retornou a lista de produtos. Atualize/reinicie o Comparacel.");
    if(snapshot!==captured || version!==lookupVersion)return;
    products.clear();if(matchedProduct)products.set(matchedProduct.id,matchedProduct);
    for(const product of data.products)products.set(product.id,product);
    // Results are suggestions: nothing is selected until the user picks the same model.
    renderProducts(matchedProduct?.id || "");
    searchStatus.textContent=data.products.length?`${data.products.length} produto(s) encontrado(s). Escolha a ficha na lista Produto no ComparaCel.`:"Nenhum produto encontrado. Tente buscar pelo modelo ou por parte do nome.";
    document.querySelector("#match-status").textContent=data.products.length?`${data.products.length} resultado(s) da busca na lista acima. Selecione a ficha somente se for o mesmo modelo.`:"Nenhum produto encontrado nesta busca.";
    status.textContent=data.products.length?"Selecione a ficha do mesmo produto para adicionar a oferta desta loja.":"Nenhum produto encontrado. Tente buscar pelo modelo ou por parte do nome.";
    persistDraft();
  }catch(error){searchStatus.textContent=error.message;status.textContent=error.message;}
  finally{button.disabled=false;}
}
document.querySelector("#search-button").addEventListener("click",searchProducts);
document.querySelector("#search").addEventListener("keydown",event=>{if(event.key==="Enter")void searchProducts();});
function publishChoice(mode,productId) {
  if(mode==="unavailable")return {};
  const checked=document.querySelector("#publish").checked;
  if(!productId)return {isActive:checked};
  const product=products.get(productId);
  return publishTouched && typeof product?.isActive==="boolean" && checked!==product.isActive ? {isActive:checked} : {};
}
async function saveProduct(mode) {
  if(!captured || saving)return;
  saving=true;
  const controls=[...document.querySelectorAll("button,input,select")];
  const disabled=controls.map(control=>control.disabled);controls.forEach(control=>control.disabled=true);
  try {
    if(!connected)throw new Error("Conecte a extensão ao Comparacel primeiro.");
    const affiliateUrl=apiPriced()?"":document.querySelector("#affiliate").value.trim();const category=document.querySelector("#category").value;const productId=productSelect.value;
    if(mode!=="unavailable" && !apiPriced() && !affiliateUrl && !matchedProduct && !(mode==="price" && savedAffiliateForSource(products.get(productId))))throw new Error("Informe o link de afiliado desta loja.");
    if(!productId && !category)throw new Error("Escolha uma categoria.");
    if(!productId)await chrome.storage.local.set({category});
    status.textContent=mode==="unavailable"?"Marcando oferta como indisponível…":mode==="price"?"Atualizando o preço…":mode==="offer"?"Salvando oferta e link de afiliado…":"Salvando produto e imagem…";
    const result=await api("POST",{capture:captured,affiliateUrl,category,mode,...(productId?{productId}:{}),...(!productId && confirmedCategory===category?{categoryConfirmed:true}:{}),...publishChoice(mode,productId)});
    matchedProduct=result.product;products.clear();products.set(result.product.id,result.product);renderProducts();
    document.querySelector("#match-status").textContent=`Já cadastrado: ${result.product.name}.`;
    publishTouched=false;
    status.textContent=`${result.product.name}: ${result.message} ${(result.warnings || []).join(" ")}${typeof result.product.isActive==="boolean"?` Situação: ${result.product.isActive?"publicado na vitrine":"não publicado"}.`:""}`;
  }catch(error){
    status.textContent=error.message;
    // The next click confirms the chosen category explicitly.
    if(error.code==="category-mismatch"){confirmedCategory=document.querySelector("#category").value;if(error.expectedCategory && !detectedCategory?.category)detectedCategory={category:error.expectedCategory,source:"title"};status.textContent=`${error.message} Para manter ${categoryName(confirmedCategory)}, clique de novo em importar.`;}
  }
  finally{controls.forEach((control,index)=>control.disabled=disabled[index]);saving=false;renderActions();persistDraft();}
}
for(const [id,mode] of [["import","import"],["update-price","price"],["mark-unavailable","unavailable"],["update-full","full"],["save-offer","offer"]])document.querySelector(`#${id}`).addEventListener("click",()=>void saveProduct(mode));
document.querySelector("#download").addEventListener("click",()=>{
  if (!captured) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(captured,null,2)],{type:"application/json"}));
  const link = document.createElement("a");link.href=url;link.download=`comparacel-${captured.source}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
function showCapture() {
  document.querySelector("#affiliate-field").hidden=apiPriced();
  document.querySelector("#amazon-help").hidden=!apiPriced();
  for(const id of ["get-affiliate","affiliate-help"])document.querySelector(`#${id}`).hidden=captured?.source!=="mercadolivre";
  const shopee=captured?.source==="shopee";
  document.querySelector("#shopee-help").hidden=!shopee;document.querySelector("#shopee-help").textContent="";
  if(shopee)document.querySelector("#get-affiliate").hidden=false;
  document.querySelector("#get-affiliate").textContent=`Obter link de afiliado ${shopee?"da Shopee":"do Mercado Livre"}`;
    document.querySelector("#name").textContent = captured.name;
    document.querySelector("#price").textContent = apiPriced()?"Preço confirmado pela Amazon ao salvar":(captured.price===null?"Preço não disponível":new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(captured.price)) + (captured.condition === "pix" ? " no Pix" : "");
    document.querySelector("#specs-status").textContent=captured.specs.length?`${captured.specs.length} características coletadas para a ficha técnica.`:"Nenhuma característica encontrada. Abra a seção de características do anúncio e clique em coletar novamente antes de importar.";
  document.querySelector("#preview").hidden=false;
}
function persistDraft() {
  if(!draftKey || !captured)return;
  void chrome.storage.local.set({[draftKey]:{
    capture:captured,site:site.value,savedAt:Date.now(),matchedProduct,
    products:[...products.values()],selected:productSelect.value,
    search:document.querySelector("#search").value,affiliate:document.querySelector("#affiliate").value,
    category:document.querySelector("#category").value,detectedCategory,captureWarning,searchOpen:document.querySelector("#search-controls").open,
    matchStatus:document.querySelector("#match-status").textContent,status:status.textContent
  }});
}
for(const id of ["search","affiliate","category","product"]) {
  document.querySelector(`#${id}`).addEventListener("input",persistDraft);
  document.querySelector(`#${id}`).addEventListener("change",persistDraft);
}
document.querySelector("#search-controls").addEventListener("toggle",persistDraft);
// Restore the current announcement before deciding whether to collect again.
void initializePopup().catch(error=>{status.textContent=error.message;});

document.querySelector("#batch").addEventListener("click",()=>{ window.location.href="batch.html"; });

// Obtain the portal-generated URL only after an explicit click, then let the user save the offer.
document.querySelector("#get-affiliate").addEventListener("click",async(event)=>{
  const button=event.currentTarget;
  if(captured?.source==="shopee") {
    button.disabled=true;
    try {await fillShopeeAffiliate(true);} finally {button.disabled=false;}
    return;
  }
  button.disabled=true;collect.disabled=true;
  try {
    if(captured?.source!=="mercadolivre")throw new Error("Colete primeiro o produto do Mercado Livre nesta página.");
    const expected=captured.pageUrl;
    const tab=capturedTabId && chrome.tabs.get ? await chrome.tabs.get(capturedTabId) : (await chrome.tabs.query({active:true,currentWindow:true}))[0];
    if(!tab?.id || tab.url!==expected)throw new Error("A página mudou. Colete o produto novamente antes de obter o link.");
    const world="MAIN";
    status.textContent="Abrindo o painel da loja e aguardando o link de afiliado…";
    await chrome.scripting.executeScript({target:{tabId:tab.id},world,files:["affiliate.js"]});
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},world,func:url=>globalThis.comprarJogoGetAffiliateLink(url),args:[expected]});
    const url=new URL(result);
    if(url.protocol!=="https:" || url.hostname!=="meli.la" || url.username || url.password)throw new Error("O painel não retornou um link de afiliado válido.");
    if(captured?.pageUrl!==expected)throw new Error("O produto coletado mudou. Obtenha o link novamente.");
    document.querySelector("#affiliate").value=url.href;
    status.textContent="Link de afiliado preenchido. Confira a etiqueta no painel da loja e clique em Adicionar / atualizar este anúncio e afiliado para salvar.";
    persistDraft();
  }catch(error){status.textContent=error.message || "Não foi possível obter o link de afiliado.";}
  finally{button.disabled=false;collect.disabled=false;}
});

document.querySelector("#discovery").addEventListener("click",()=>void openAutomationTab());

let automationProgress=null;
function renderAutomationProgress(progress){
 automationProgress=progress;document.querySelector('#automation-empty').hidden=Boolean(progress);const card=document.querySelector('#automation-monitor');card.hidden=!progress;if(!progress)return;
 const total=Math.max(0,Number(progress.total)||0),processed=Math.max(0,Math.min(total,Number(progress.processed)||0));
 const stale=progress.status==='running'&&Date.now()-Number(progress.updatedAt)>120000;
 document.querySelector('#automation-monitor-title').textContent=stale?'Automação sem atualização recente':progress.status==='running'?'Atualização automática em andamento':progress.status==='complete'?'Atualização automática encerrada':'Atualização automática pausada';
 document.querySelector('#automation-monitor-count').textContent=`${processed} de ${total} produtos processados`;
 const bar=document.querySelector('#automation-monitor-bar');bar.max=Math.max(total,1);bar.value=processed;
 document.querySelector('#automation-monitor-stats').textContent=`${Number(progress.updated)||0} ofertas salvas/atualizadas · ${Number(progress.affiliates)||0} afiliados obtidos`;
 document.querySelector('#automation-monitor-product').textContent=progress.status==='complete'?'':progress.product||'';
 document.querySelector('#automation-monitor-message').textContent=stale?'Abra a aba da automação para conferir se ela continua aberta.':progress.status==='running'?'Atualizando a seleção: '+(progress.stores||['Amazon','Mercado Livre']).join(', ')+'.':'';
 const issue=document.querySelector('#automation-monitor-issue');issue.hidden=!progress.message||progress.status==='running';issue.textContent=progress.message||'';
 globalThis.comparacelRenderSearchResults(document.querySelector('#automation-store-results'),progress.results?.current?[progress.results.current]:[]);
 globalThis.comparacelRenderSearchResults(document.querySelector('#automation-search-results'),progress.results?.recent||[]);
 document.querySelector('#automation-pause').disabled=progress.status!=='running'||stale;
}
async function openAutomationTab(){
 const saved=(await chrome.storage.local.get('comparacel:automation-progress'))['comparacel:automation-progress'];
 if(Number.isInteger(saved?.automationTabId)){
  try{const tab=await chrome.tabs.get(saved.automationTabId);if(tab?.url===chrome.runtime.getURL('discovery.html')){await chrome.tabs.update(saved.automationTabId,{active:true});return;}}catch{ /* The tab was closed; open the saved checkpoint. */ }
 }
 await chrome.tabs.create({url:chrome.runtime.getURL('discovery.html')});
}
void chrome.storage.local.get('comparacel:automation-progress').then(data=>renderAutomationProgress(data['comparacel:automation-progress'])).catch(()=>{});
chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes['comparacel:automation-progress'])renderAutomationProgress(changes['comparacel:automation-progress'].newValue);});
document.querySelector('#automation-open').addEventListener('click',()=>void openAutomationTab());
document.querySelector('#automation-pause').addEventListener('click',async()=>{await chrome.storage.local.set({'comparacel:automation-control':{action:'pause',at:Date.now()}});document.querySelector('#automation-pause').disabled=true;});
setInterval(()=>{if(automationProgress)renderAutomationProgress(automationProgress);},15000);


// Mode switches are local UI state: queue notifications never replace a manual capture.
function setPanelMode(mode){
 const manual=mode==='manual';
 document.querySelector('#manual-panel').hidden=!manual;
 document.querySelector('#automation-panel').hidden=manual;
 for(const [id,selected]of [['manual-mode',manual],['automation-mode',!manual]]){const button=document.querySelector('#'+id);button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;}
}
for(const [id,mode]of [['manual-mode','manual'],['automation-mode','automation']]){
 const button=document.querySelector('#'+id);
 button.addEventListener('click',()=>setPanelMode(mode));
 button.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?'manual':event.key==='End'?'automation':mode==='manual'?'automation':'manual';setPanelMode(next);document.querySelector(next==='manual'?'#manual-mode':'#automation-mode').focus();}});
}
document.querySelector('#automation-start').addEventListener('click',()=>void openAutomationTab());
