globalThis.comparacelReadProductTitle = function () {
 return document.querySelector('#productTitle, h1.ui-pdp-title, [data-testid="heading-product-title"]')?.textContent?.replace(/\s+/g,' ').trim() || '';
};

globalThis.comparacelIsPageReady = function () {
 // Ads, images and analytics can keep a useful page in the loading state.
 // Readiness is only permission to try the existing validated readers.
 const product=document.querySelector('#productTitle, h1.ui-pdp-title, [data-testid="heading-product-title"]');
 if(product?.textContent?.trim() && /\d/.test(document.querySelector('#corePriceDisplay_desktop_feature_div .a-price, #corePrice_feature_div .a-price, #apex_desktop .priceToPay, .ui-pdp-price, [data-testid="price-value"]')?.textContent||''))return true;
 return Boolean(document.querySelector('[data-component-type="s-search-result"][data-asin] h2, .poly-card .poly-component__title, .ui-search-layout__item .poly-component__title, .ui-search-layout__item .ui-search-item__title, [data-testid="product-card-container"] [data-testid="product-title"]'));
};

globalThis.comparacelReadSearch = function (marketplace) {
 const core=globalThis.comparacelDiscovery;
 const text=node=>node?.textContent?.replace(/\s+/g,' ').trim() || '';
 const heading=core.normalize(text(document.querySelector('h1')));
 if(/captcha|verificacao|robot|entrar|login|access denied/.test(heading) || /captcha|verification|az-request-verify|signin|\/login/i.test(location.href))throw new Error('Conclua a verificação ou login da loja e continue.');

 const pageErrorText=(document.body?.innerText || document.body?.textContent || '').slice(0,12000);
 if(/writableEnded|internal server error|500\s*[-–:]?\s*(?:server|internal|cannot)/i.test(pageErrorText) || (/^\s*500\s*$/.test(document.querySelector('h1')?.textContent || '') && pageErrorText.length<2000)){
  const error=new Error('A página da Magazine Luiza retornou erro 500. A loja não carregou a busca ou o produto.');error.code='STORE_SERVER_ERROR';throw error;
 }
 const isAmazon=marketplace==='amazon', isMagalu=marketplace==='magalu';
 if(!(isMagalu?['www.magazinevoce.com.br','magazinevoce.com.br','www.magazineluiza.com.br','magazineluiza.com.br']:isAmazon?['www.amazon.com.br','amazon.com.br']:['lista.mercadolivre.com.br','www.mercadolivre.com.br','mercadolivre.com.br']).includes(location.hostname))throw new Error('A busca abriu fora da loja esperada.');
 const diagnostic={version:'1.13.1',marketplace,hostname:location.hostname,path:location.pathname.slice(0,160),readyState:document.readyState,visibility:document.visibilityState,pageTitle:String(document.title || '').slice(0,160),totalLinks:0,frames:document.querySelectorAll('iframe').length,textLength:document.body?.textContent?.length || 0,roots:1,cards:0,titles:0,links:0,fallbackLinks:0,accepted:0,rejected:[]};
 globalThis.comparacelSearchDiagnostics=diagnostic;
 const roots=[document];
 // Open shadow roots are uncommon here, but should not make visible links unreadable.
 for(let i=0;i<roots.length && roots.length<50;i++)for(const node of roots[i].querySelectorAll('*'))if(node.shadowRoot && !roots.includes(node.shadowRoot))roots.push(node.shadowRoot);
 diagnostic.roots=roots.length;
 const queryAll=selector=>roots.flatMap(root=>[...root.querySelectorAll(selector)]);
 const allLinks=queryAll('a[href]');diagnostic.totalLinks=allLinks.length;
 const cards=new Set(queryAll(isMagalu?'[data-testid="product-card-container"], [data-testid="product-card"]':isAmazon?'[data-component-type="s-search-result"][data-asin]':'.ui-search-layout__item, .poly-card, .ui-search-result__wrapper, .ui-search-result'));
 diagnostic.cards=cards.size;
 const empty=[...document.querySelectorAll('#search h2, .ui-search-rescue__title, [data-testid="search-empty-result"]')].some(node=>/nenhum resultado|nenhum anuncio|nao encontramos|nao ha anuncios|no results/.test(core.normalize(text(node))));
 if(!cards.size && empty){diagnostic.accepted=0;diagnostic.empty=true;return [];}
 const items=[];
 function destination(raw) {
  let url;try{url=new URL(raw,location.href);}catch{return null;}
  if(url.protocol!=='https:' || url.username || url.password)return null;
  if(isMagalu)return core.magaluAffiliate(url.href)?url.href:null;
  if(isAmazon){
   let id=core.identity('amazon',url.href);
   if(!id && ['www.amazon.com.br','amazon.com.br'].includes(url.hostname) && ['/sspa/click','/gp/slredirect/picassoRedirect.html'].includes(url.pathname)){
    for(const field of ['url','redirectUrl']){
     const nested=url.searchParams.get(field);if(!nested)continue;
     try{id=core.identity('amazon',new URL(nested,url.origin).href);}catch{/* Not a product URL. */}
     if(id)break;
    }
   }
   return id?`https://www.amazon.com.br/dp/${id}`:null;
  }
  const product=['www.mercadolivre.com.br','mercadolivre.com.br','produto.mercadolivre.com.br'].includes(url.hostname) && /MLB(?:U|-)?\d+/i.test(url.pathname);
  const sponsored=/(^|\.)mercadolivre\.com\.br$/.test(url.hostname) && /^\/mclics\/clicks\/?$/.test(url.pathname);
  return product || sponsored?url.href:null;
 }
 function add(card,forcedLink=null) {
  const titleNode=forcedLink || card.querySelector(isMagalu?'[data-testid="product-title"], h2, h3':isAmazon?'h2':'.poly-component__title, .ui-search-item__title, h2, h3');
  const link=forcedLink || titleNode?.closest('a[href]') || titleNode?.querySelector('a[href]') || card.querySelector(isMagalu?'a[href*="/p/"]':isAmazon?'h2 a, a:has(h2), a.a-link-normal[href*="/dp/"], a.a-link-normal[href*="/sspa/click"]':'a.poly-component__title, a.ui-search-link, a:has(h2), a:has(h3)');
  const title=text(titleNode) || text(link) || link?.getAttribute('aria-label') || link?.getAttribute('title') || link?.querySelector('img[alt]')?.getAttribute('alt');
  if(title)diagnostic.titles++;
  if(link)diagnostic.links++;
  if(!link || !title)return;
  const url=destination(link.getAttribute('href'));
  if(!url){
   try{const rejected=new URL(link.getAttribute('href'),location.href);if(diagnostic.rejected.length<3)diagnostic.rejected.push(`${rejected.hostname}${rejected.pathname.slice(0,100)}`);}catch{/* Unusable link. */}
   return;
  }
  const money=card.querySelector(isMagalu?'[data-testid="price-value"], [data-testid="product-price"]':isAmazon?'.a-price:not(.a-text-price) .a-offscreen':'.poly-price__current .andes-money-amount, .ui-search-price__second-line .andes-money-amount, .andes-money-amount:not(.andes-money-amount--previous)');
  const fraction=text(money?.querySelector('.andes-money-amount__fraction'));
  const cents=text(money?.querySelector('.andes-money-amount__cents')) || '00';
  const raw=!isAmazon && fraction?`${fraction},${cents}`:text(money);
  const price=Number(raw.replace(/[^\d,]/g,'').replace(',','.')) || null;
  const salesFields=[...card.querySelectorAll('span, p')].map(text).filter(value=>/vendidos|vendidas|comprados|compradas|compras|bought/i.test(value)).sort((a,b)=>a.length-b.length);
  const sold=core.normalize(salesFields[0] || '').match(/(\d[\d.,]*)\s*(mil|k)?\+?\s*(?:vendidos|vendidas|comprados|compradas|compras|bought)/);
  const sales=sold?Number(sold[1].replace(/\./g,'').replace(',','.'))*(sold[2]?1000:1):null;
  const condition=core.listingCondition(`${title} ${text(card.querySelector('.poly-component__item-condition, .ui-search-item__condition, [data-testid="product-condition"], [data-cy="condition"]'))} `);
  if(condition==='used'){diagnostic.usedRejected=(diagnostic.usedRejected||0)+1;return;}
  const shipping=core.shippingOrigin(text(card).replace(text(titleNode) || String(title),''));
  const ratingText=text(card.querySelector('.a-icon-alt, .poly-reviews__rating, .ui-search-reviews__rating-number'));
  const ratingMatch=ratingText.match(/([0-5](?:[.,]\d+)?)\s*(?:de|out of|$)/i);
  const rating=ratingMatch?Number(ratingMatch[1].replace(',','.')):null;
  items.push({marketplace,title:String(title).slice(0,300),url,price,sales,rating,shipping,condition});
 }
 for(const card of cards)add(card);
 if(!items.length && !diagnostic.usedRejected){
  // Fall back to product links rather than guessing new card class names.
  for(const anchor of allLinks){
   if(!destination(anchor.getAttribute('href')))continue;
   diagnostic.fallbackLinks++;
   let card=anchor.closest('article, li, [data-asin]') || anchor.parentElement || anchor;
   if(!anchor.closest('article, li, [data-asin]')){
    let node=anchor.parentElement;
    for(let depth=0;node && node!==document.body && depth<6;depth++,node=node.parentElement){
     if(node.querySelector('.andes-money-amount, .a-price, [data-testid="price-value"]') && text(node).length<5000){card=node;break;}
    }
   }
   add(card,anchor);
  }
 }
 // Some storefronts deliver semantic product lists before rendering their cards.
 if(!items.length && !diagnostic.usedRejected){
  function visit(value){
   if(Array.isArray(value)){value.forEach(visit);return;}
   if(!value || typeof value!=='object')return;
   const types=[value['@type']].flat();
   if(types.includes('ItemList')){visit(value.itemListElement);return;}
   if(types.includes('ListItem')){visit(value.item);return;}
   if(types.includes('Product')){
    const offer=Array.isArray(value.offers)?value.offers[0]:value.offers;
    if(/Used|Refurbished|Damaged/.test(String(offer?.itemCondition||value.itemCondition||''))||core.listingCondition(value.name)==='used'){diagnostic.usedRejected=(diagnostic.usedRejected||0)+1;return;}
    const url=destination(value.url || offer?.url);
    if(url && typeof value.name==='string')items.push({marketplace,title:value.name.slice(0,300),url,price:offer?.priceCurrency==='BRL' && Number(offer.price)>0?Number(offer.price):null,sales:null,shipping:'unknown'});
   }
   visit(value['@graph']);
  }
  for(const script of queryAll('script[type="application/ld+json"]'))try{visit(JSON.parse(script.textContent));}catch{/* Optional metadata. */}
 }
 diagnostic.accepted=items.length;
 if(!items.length && diagnostic.usedRejected)return [];
 if(!items.length)throw new Error(`Não foi possível ler resultados desta busca. Leitor ${diagnostic.version}: ${diagnostic.cards} cartões, ${diagnostic.totalLinks} links na página, ${diagnostic.links} links de anúncios reconhecidos.`);
 return core.rank(items);
};

globalThis.comparacelReadCondition = function () {
 const core = globalThis.comparacelDiscovery;
 const nonNew = /\b(usad[oa]s?|used|renewed|recondicionad[oa]s?|seminov[oa]s?|reembalad[oa]s?|mostruario|refurbished|open box)\b/;
 // The selected listing title overrides generic/new offer metadata.
 for (const title of document.querySelectorAll('h1, #productTitle')) {
  if (title.getClientRects().length && nonNew.test(core.normalize(title.textContent))) return 'used';
 }
 const chosen=globalThis.comparacelReadAmazonOffer?.();
 if(chosen)return chosen.condition;
 // Amazon stores the selected offer's condition in hidden form fields.
 // Read the value, not textContent; never infer new merely from a buy button.
 let selectedNew = false;
 for (const field of document.querySelectorAll('#condition, #buybox input[name="condition"], #desktop_buybox input[name="condition"], #buybox_feature_div input[name="condition"], #qualifiedBuybox input[name="condition"], #addToCart input[name="condition"], #buybox input[name="itemCondition"], #desktop_buybox input[name="itemCondition"]')) {
  const form=field.closest('form');
  if(form && !form.getClientRects().length)continue;
  const value=core.normalize(field.value || field.getAttribute('value') || '');
  if(nonNew.test(value) || /^(?:used|refurbished|renewed)(?: |$)/.test(value))return 'used';
  if(/^(?:new|novo|nova)(?: condition| new)?$/.test(value))selectedNew=true;
 }
 // The current Amazon layout declares available buying conditions in its
 // product-specific state, even when the buy box omits a visible condition.
 if(typeof location!=='undefined' && /(^|\.)amazon\.com\.br$/.test(location.hostname)){
  const asin=core.identity('amazon',location.href);
  for(const script of document.querySelectorAll('script[data-a-state]')){
   try{
    const key=JSON.parse(script.getAttribute('data-a-state')||'{}').key;
    if(key!=='vas-base-vm')continue;
    const data=JSON.parse(script.textContent);
    if(!asin || data.productAsin!==asin || !Array.isArray(data.buyingOptionTypes) || data.buyingOptionTypes.length!==1)continue;
    const type=String(data.buyingOptionTypes[0]).toUpperCase();
    if(type==='NEW')selectedNew=true;
    if(/USED|REFURBISHED|RENEWED/.test(type))return 'used';
   }catch{ /* Optional offer metadata. */ }
  }
 }

 const nodes = document.querySelectorAll('[data-testid="product-condition"], .ui-pdp-subtitle, #condition, #newBuyBoxPrice, #condition-selector, #buyNewSection, #newAccordionRow, #newOfferAccordionRow, #availability, #merchant-info, #productCondition, #usedBuySection, #usedOnlyBuybox');
 let isNew = selectedNew;
 for (const node of nodes) {
  if (!node.getClientRects().length) continue;
  const text = core.normalize(node.textContent);
  if (nonNew.test(text)) return 'used';
  if (/\b(novo|nova|new)\b/.test(text) || ['newBuyBoxPrice','buyNewSection','newAccordionRow','newOfferAccordionRow'].includes(node.id)) isNew = true;
 }
 if (isNew) return 'new';
 function condition(value) {
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value)) { for (const child of value) { const found=condition(child); if(found)return found; } return null; }
  const type = [value['@type']].flat();
  if (type.includes('Product') || type.includes('Offer')) {
   const c = value.itemCondition;
   if (typeof c === 'string' && /(?:\/|^)NewCondition$/.test(c)) return 'new';
   if (typeof c === 'string' && /(?:Used|Refurbished|Damaged)Condition$/.test(c)) return 'used';
   const nested = condition(value.offers); if (nested) return nested;
  }
  return condition(value['@graph']);
 }
 for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
  try { const found=condition(JSON.parse(script.textContent)); if(found)return found; } catch { /* Optional metadata. */ }
 }
 return 'unknown';
};

// Read the selected offer's fulfilment area, independently from manufacturing country.
globalThis.comparacelReadShippingOrigin = function () {
 const chosen=globalThis.comparacelReadAmazonOffer?.();
 if(chosen)return globalThis.comparacelDiscovery.shippingOrigin(chosen.shippingText);
 const selectors='[data-testid="shipping-origin"], [data-testid="delivery"], .ui-pdp-shipping, [class*="ui-pdp-shipping"], [class*="ui-pdp-international"], .ui-pdp-delivery, [data-testid="shipping-origin"], #shipsFromSoldBy_feature_div, #fulfillerInfoFeature_feature_div, #tabular-buybox, #merchant-info, #deliveryBlockMessage, #mir-layout-DELIVERY_BLOCK, #amazonGlobal_feature_div, #agsBadge_feature_div';
 const nodes=[...document.querySelectorAll(selectors)].filter(node=>node.getClientRects().length);
 return globalThis.comparacelDiscovery.shippingOrigin(nodes.map(node=>node.textContent).join(' '));
};
