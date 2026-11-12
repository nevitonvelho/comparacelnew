// Shared by the discovery screen and its DOM reader. No requests or mutations.
globalThis.comparacelDiscovery = (() => {
 const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
 function identity(marketplace, value) {
  try {
   const url = new URL(value);
   if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
   if(marketplace==='shopee'&&['shopee.com.br','www.shopee.com.br'].includes(url.hostname)){const match=url.pathname.match(/\/product\/(\d+)\/(\d+)(?:\/|$)/)||url.pathname.match(/-i\.(\d+)\.(\d+)(?:\/|$)/);return match?`SHP${match[1]}-${match[2]}`:null;}
   if (marketplace === 'magalu' && ['magazinevoce.com.br','www.magazinevoce.com.br','magazineluiza.com.br','www.magazineluiza.com.br'].includes(url.hostname)){const id=url.pathname.match(/\/p\/([a-z0-9]{6,20})(?:\/|$)/i)?.[1];return id?'MAG'+id.toUpperCase():null;}
   if (marketplace === 'amazon' && ['amazon.com.br','www.amazon.com.br'].includes(url.hostname)) return url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1].toUpperCase() || null;
   if (marketplace !== 'mercado-livre' || !['mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br'].includes(url.hostname)) return null;
   const fragment = new URLSearchParams(url.hash.slice(1));
   const filter = url.searchParams.get('pdp_filters')?.match(/(?:^|[|,])item_id:(MLB-?\d{6,})(?=$|[|,])/i)?.[1];
   const selected = [filter,url.searchParams.get('wid'),url.searchParams.get('item_id'),fragment.get('wid'),fragment.get('item_id')].map(v=>String(v || '').match(/^MLB-?(\d{6,})$/i)?.[1]).find(Boolean);
   const direct = url.pathname.match(/\bMLB-?(\d{6,})\b/i)?.[1];
   const id = /\/(?:p|up)\//i.test(url.pathname) ? selected : direct || selected;
   return id ? `MLB${id}` : /\/p\/(MLB\d+)(?:\/|$)/i.test(url.pathname) ? 'catalog:'+url.pathname.match(/\/p\/(MLB\d+)(?:\/|$)/i)[1].toUpperCase() : null;
  } catch { return null; }
 }
 // Same rule as lib/catalog-curation.ts listingMarkers: accessories naming the
 // model ("Capa iPhone 15") and non-new units are never the catalog product.
 function listingMarkers(value){
  const text=normalize(value);
  return {
   accessory:/\b(?:capas?|capinhas?|peliculas?|vidro temperado|protetor de tela|(?:carregador|fonte|cabo|case) para)\b/.test(text),
   notNew:/\b(?:usad[oa]s?|seminov[oa]s?|recondicionad[oa]s?|reembalad[oa]s?|vitrine|mostruario|open box|refurbished|renewed)\b/.test(text)
  };
 }
 function markerConflict(title,base){const page=listingMarkers(title),product=listingMarkers(base);return page.accessory!==product.accessory||page.notNew&&!product.notNew;}
 function matches(title, target) {
  const titleText=value=>normalize(String(value || '').replace(/([a-z0-9]*[a-z][a-z0-9]*\d[a-z0-9]*)\/[a-z0-9-]+/gi,'$1'));
  const colors=value=>value.replace(/\b(preta|branca|vermelha|dourada|roxa)\b/g,color=>({preta:'preto',branca:'branco',vermelha:'vermelho',dourada:'dourado',roxa:'roxo'}[color]));
  const text=colors(titleText(title)), base=colors(titleText(target.product_name));
  if(/\b(usado|usada|seminovo|seminova|recondicionado|renewed|replica)\b/.test(text))return false;
  if(markerConflict(title,target.product_name||''))return false;
  const stop=new Set(['de','da','do','das','dos','com','para','e','a','o','um','uma','produto','novo','nova']);
  const tokens=value=>normalize(value).replace(/(\d)\s+(gb|tb|mb|kg|btu|btus|hz|v|w)\b/g,'$1$2').split(' ').filter(w=>w && !stop.has(w));
  const expected=tokens(base), actual=tokens(text);
  if(expected.length<2)return expected.length===1 && actual.includes(expected[0]);
  // Bare numbers include brand names (3 Corações) and marketing claims.
  // Only typed capacities/voltage and screen diagonals carry variant identity.
  if(/\b(tv|televisor|monitor)\b/.test(base+' '+text)){
   const diagonal=value=>value.match(/\b(\d{2,3})\s*(?:hd|full hd|4k|polegadas?|pol)\b/)?.[1];
   if(diagonal(base)&&diagonal(text)&&diagonal(base)!==diagonal(text))return false;
  }
  const generation=value=>value.match(/\biphone\s*(\d{1,2})\b/)?.[1];
  if(generation(base)&&generation(text)&&generation(base)!==generation(text))return false;
  const shared=expected.filter(w=>actual.includes(w));
  const models=words=>[...words,...Array.from(words.join(' ').matchAll(/\b([a-z]{1,5})[ -]+(\d{1,5}[a-z]{0,3})\b/g),m=>/^\d+(?:gb|tb|mb|mbps|ghz|mhz|hz|w|v|kg|l|mm|cm|g|k)$/.test(m[2])||['wifi','wi','usb','hdmi','hdr','de','com','ate','tv','hd','full','smart'].includes(m[1])?'':m[1]+m[2])].filter(w=>/[a-z]/.test(w) && /\d/.test(w) && !/^\d+(?:gb|tb|mb|mbps|gbps|ghz|mhz|kg|l|btu|btus|hz|v|w|k|g)$/.test(w) && !/^(?:hdr|hdmi|usb|wifi|bluetooth)\d/.test(w));
  const explicitModels=(target.specs||[]).filter(spec=>/^(?:modelo|model|numero do modelo|nome do modelo|modelo do fabricante)$/.test(normalize(spec.name||''))).map(spec=>normalize(spec.value||spec.display||spec.value_text||'').replace(/ /g,''));
  const explicitMatch=explicitModels.some(model=>model.length>=4&&text.replace(/ /g,'').includes(model));
  const a=models(expected),b=models(actual);
  if(a.length && !explicitMatch && a.some(w=>!b.includes(w)))return false;
  // Matching model codes carry more identity than optional marketing descriptions.
  if(!a.length && !explicitMatch && (shared.length<Math.min(3,expected.length) || shared.length/expected.length<0.65))return false;
  for(const unit of ['gb','tb','mb','kg','btu','btus','hz','v','w']){
   const re=new RegExp('^\\d+'+unit+'$'), e=expected.filter(w=>re.test(w)),v=actual.filter(w=>re.test(w));
   if(e.length && v.length && e.some(w=>!v.includes(w)))return false;
  }
  for(const variant of ['pro','max','plus','mini','ultra','lite','preto','branco','azul','verde','rosa','prata','dourado']){
   if(expected.includes(variant)!==actual.includes(variant) && (['pro','max','plus','mini','ultra','lite'].includes(variant) || expected.includes(variant)))return false;
  }
  return true;
 }
 function offerCandidate(title,target,actualBrand=''){
  const brand=value=>normalize(value).replace(/^grupo /,'').replace(/^(3 coracoes|3coracoes|tres)$/,'tres coracoes');
  const expectedBrand=brand(target.brand_name||target.brandName||(target.specs||[]).find(spec=>/^(marca|fabricante|nome da marca)$/.test(normalize(spec.name)))?.value||'');
  const observed=brand(actualBrand);const unknown=new Set(['','generico','generic','sem marca']);
  if(!unknown.has(expectedBrand)&&!unknown.has(observed)&&expectedBrand!==observed)return false;
  const text=normalize(title),base=normalize(target.product_name||target.name);
  // Without a brand read from the page, the title itself must name the product's
  // brand: generic words ("air cooler amd intel 120mm preto") prove nothing.
  if(unknown.has(observed)&&!unknown.has(expectedBrand)&&!(' '+text+' ').includes(' '+expectedBrand+' ')&&!(expectedBrand.includes(' ')&&text.replace(/ /g,'').includes(expectedBrand.replace(/ /g,''))))return false;
  if(listingCondition(text)==='used')return false;
  const accessory=value=>/^(suporte|capa|pelicula|carregador|cabo|controle remoto|refil|peca|capsulas)\b/.test(value);
  if(accessory(text)!==accessory(base)||markerConflict(text,base))return false;
  const nums=(value,unit)=>Array.from(value.matchAll(new RegExp('\\b(\\d+)\\s*'+unit+'\\b','g')),m=>m[1]);
  for(const unit of ['gb','tb','v']){const a=nums(base,unit),b=nums(text,unit);if(a.length&&b.length&&!a.some(value=>b.includes(value)))return false;}
  const generation=value=>value.match(/\biphone\s*(\d+)\b/)?.[1];
  if(generation(base)&&generation(text)&&generation(base)!==generation(text))return false;
  const colors=value=>Array.from(value.matchAll(/\b(preto|preta|branco|branca|azul|rosa|prata|vermelho|vermelha)\b/g),m=>m[1].replace(/preta/,'preto').replace(/branca/,'branco').replace(/vermelha/,'vermelho'));
  const a=colors(base),b=colors(text);if(a.length&&b.length&&!a.some(value=>b.includes(value)))return false;
  const words=value=>normalize(value).split(' ').filter(word=>word.length>1&&!['de','da','do','com','para','sem','novo','nova','produto'].includes(word));
  const left=[...new Set(words(base))],right=[...new Set(words(text))];
  const shared=left.filter(word=>right.includes(word));
  const named=(target.specs||[]).filter(spec=>/modelo|model/.test(normalize(spec.name))).map(spec=>normalize(spec.value||spec.value_text||'').replace(/ /g,''));
  if(shared.length&&named.some(model=>model.length>=3&&text.replace(/ /g,'').includes(model)))return true;
  return shared.length>=2&&shared.length/Math.max(1,Math.min(left.length,right.length))>=0.4;
 }
 function offerSimilarity(title,target){
  if(!offerCandidate(title,target))return 0;
  const manufacturerCode=value=>String(value||'').toLowerCase().match(/\brm-[a-z0-9]+(?:-[a-z0-9]+)+\b/)?.[0];
  const expectedCode=manufacturerCode(target.product_name||target.name),actualCode=manufacturerCode(title);
  if(expectedCode&&actualCode&&expectedCode!==actualCode)return 0;
  const words=value=>[...new Set(normalize(value).replace(/\b(ap|sf|sm|cm|ar|mw|mr|tl|re) (\d[a-z0-9]*)\b/g,'$1$2').replace(/\b(\d{1,3}) (\d{3})\b/g,'$1$2').split(' ').filter(word=>word.length>1&&!['de','da','do','com','para','sem','novo','nova','produto','smart','hdmi','usb','hdr10','dolby','audio','wi','fi'].includes(word)))];
  const left=words(target.product_name||target.name),right=words(title),shared=left.filter(word=>right.includes(word));
  const codes=value=>normalize(value).replace(/\b(ap|sf|sm|cm|ar|mw|mr|tl|re) (\d[a-z0-9]*)\b/g,'$1$2').split(' ').filter(word=>/[a-z]/.test(word)&&/\d/.test(word)&&!/^\d+(gb|tb|mb|mbps|ghz|hz|w|v|kg|l|k|g)$|^(hdr|hdmi|usb|wifi)\d|^r(?:32|410a|290)$/.test(word));
  const a=codes(target.product_name||target.name),b=codes(title);
  for(const x of a)for(const y of b){const family=x.match(/^([a-z]+)\d/)?.[1];if(family&&y.match(/^([a-z]+)\d/)?.[1]===family&&x!==y&&!a.some(code=>b.includes(code)))return 0;}
  const named=(target.specs||[]).filter(spec=>/modelo|model/.test(normalize(spec.name))).map(spec=>normalize(spec.value||'').replace(/ /g,''));
  const model=a.some(code=>b.includes(code))||named.some(code=>code.length>=3&&normalize(title).replace(/ /g,'').includes(code));
  return Math.round(60*shared.length/Math.max(1,Math.min(left.length,right.length))+25*shared.length/Math.max(1,new Set([...left,...right]).size)+(model?15:0));
 }
 function searchTerms(target) {
  // Keep every title constraint, then add only useful identity evidence.
  // Hidden colour/voltage variants must never narrow an unspecified title.
  const family=globalThis.comparacelProductFamily?.productFamily(target);
  if(family)return family.query;
  const title=String(target.product_name || target.name || '').trim();
  if(!title)return '';
  const specs=target.specs||[];
  const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
  const safe=value=>value && value.length<=70 && !/[<>\n\r{}]|https?:|www\./i.test(value) && !/^(?:generico|generic|sem marca|nao informado|nao se aplica|desconhecido|n a)$/i.test(normalize(value));
  const compact=value=>normalize(value).replace(/ /g,'');
  const includes=(text,value)=>(' '+normalize(text)+' ').includes(' '+normalize(value)+' ')||compact(text).includes(compact(value));
  let terms=title;
  const brand=clean(target.brand_name||target.brandName||specs.find(spec=>/^(marca|fabricante|nome da marca)$/.test(normalize(spec.name)))?.value);
  if(safe(brand)&&!includes(terms,brand))terms+=' '+brand;
  // Avoid appending an unrelated structured SKU when a code is already in
  // the title. Numeric-only merchant references are poor search terms.
  const codes=value=>(value.match(/\b[a-z0-9]+(?:[-/][a-z0-9]+)*\b/gi)||[]).filter(word=>/[a-z]/i.test(word)&&/\d/.test(word)&&!/^(?:\d+(?:gb|tb|mb|mbps|ghz|mhz|hz|w|v|mah|kg|l|mm|cm|g|k|btu|btus)|(?:hdr|hdmi|usb|wifi)\d+|r(?:32|410a|290))$/i.test(compact(word)));
  if(!codes(title).length){
   for(const spec of specs){
    if(!/^(?:model|(?:(?:nome|numero|codigo|referencia)(?: do| de)? )?modelo(?: alfanumerico| do fabricante)?)$/.test(normalize(spec.name)))continue;
    const model=clean(spec.value??spec.value_text);
    if(!safe(model)||!/[a-z]/i.test(model)||!codes(model).length||model.split(' ').length>6||includes(terms,model))continue;
    terms+=' '+model;break;
   }
  }
  return terms;
 }
 function magaluProductUrl(value){
  if(!identity('magalu',value))return null;
  const url=new URL(value);
  if(['magazineluiza.com.br','www.magazineluiza.com.br'].includes(url.hostname))return url.href;
  if(!affiliate('magalu',url.href,identity('magalu',url.href)))return null;
  url.hostname='www.magazineluiza.com.br';url.pathname=url.pathname.replace(/^\/magazinecomparacel(?=\/)/,'');return url.href;
 }
 function magaluAffiliate(value){
  const id=identity('magalu',value);if(!id)return null;
  const url=new URL(value);
  if(['magazinevoce.com.br','www.magazinevoce.com.br'].includes(url.hostname))return affiliate('magalu',value,id)?url.href:null;
  if(!['magazineluiza.com.br','www.magazineluiza.com.br'].includes(url.hostname))return null;
  url.hostname='www.magazinevoce.com.br';url.pathname='/magazinecomparacel'+url.pathname;
  return affiliate('magalu',url.href,id)?url.href:null;
 }
 function syncQueueIds(previous,eligible){const known=new Set(previous.ids);const added=eligible.map(product=>product.id).filter(id=>{if(known.has(id))return false;known.add(id);return true;});return [...previous.ids,...added];}
 function resumeQueueIds(products,eligible,previous,stores){
  const remaining=new Set(products.filter(product=>missingAffiliateStores(product,stores).length).map(product=>product.id));
  const allowed=new Set(eligible.map(product=>product.id));
  const pending=[...Object.keys(previous.pending||{}).map(key=>key.split(':')[0]),previous.current].filter(id=>id&&remaining.has(id));
  return [...new Set([...pending,...previous.ids.slice(previous.cursor).filter(id=>allowed.has(id))])];
 }
 function affiliateCoverage(target){
  const links=[...new Map((target.links||[]).filter(link=>{try{return new URL(link.product_url).protocol==='https:';}catch{return false;}}).map(link=>[link.product_url,link])).values()];
  const affiliates=links.filter(link=>link.marketplace==='kabum'||affiliate(link.marketplace,link.product_url,identity(link.marketplace,link.product_url)));
  return {links:links.length,affiliates:affiliates.length,missing:missingAffiliateStores(target)};
 }
 function singleLinkProducts(products){
  return products.filter(product=>{const coverage=affiliateCoverage(product);return coverage.missing.length>0&&(coverage.affiliates===1||coverage.links===1);});
 }
 function listingCondition(value){
  const text=normalize(value);
  if(/\b(usad[oa]s?|seminov[oa]s?|recondicionad[oa]s?|reembalad[oa]s?|mostruario|renewed|refurbished|used|open box)\b/.test(text))return 'used';
  return /\b(novo|nova|new)\b/.test(text)?'new':'unknown';
 }
 function searchUrl(target, marketplace, fallback=false, broad=false) {
  const full=searchTerms(target,marketplace,fallback);
  const terms=broad?full.split(/[,;|]/)[0].replace(/[+]/g,' ').split(/\s+/).filter(Boolean).slice(0,6).join(' '):full;
  if(marketplace==='shopee')return 'https://affiliate.shopee.com.br/offer/product_offer';
  if(marketplace==='magalu')return (fallback?'https://www.magazineluiza.com.br/busca/':'https://www.magazinevoce.com.br/magazinecomparacel/busca/')+terms.split(/\s+/).filter(Boolean).map(encodeURIComponent).join('+')+'/';
  if(marketplace==='amazon')return `https://www.amazon.com.br/s?k=${encodeURIComponent(terms)}&rh=p_n_condition-type%3A13862762011`;
  return `https://lista.mercadolivre.com.br/${encodeURIComponent(terms.replace(/\s+/g,'-'))}_ITEM*CONDITION_2230284`;
 }
 function shippingOrigin(value) {
  const text=normalize(value);
  // Shipping evidence only: Product language and manufacture are unrelated.
  if(/\b(internacional|amazon global|amazonglobal|global store|taxas de importacao|import fees|import charges|envio do exterior|enviado do exterior|estoque no exterior)\b/.test(text))return 'international';
  const foreign='(?:china|estados unidos|eua|united states|japao|japan|hong kong|alemanha|germany|reino unido|united kingdom|espanha|spain|portugal|franca|france|italia|italy|canada|mexico|argentina|chile|uruguai|paraguai|coreia|taiwan)';
  if(new RegExp('\\b(?:enviado|enviada|envio|remetido|despachado|expedido|origem|ships from|dispatches from)\\s+(?:(?:por|pela|de|do|da|dos|das|from|em)\\s+){0,3}'+foreign+'\\b').test(text))return 'international';
  if(/\b(envio nacional|envio local|venda nacional|estoque no brasil|estoque nacional|produto no brasil|origem brasil|origem do envio brasil|enviado do brasil|enviado de brasil|enviada do brasil|envio do brasil|envio de brasil|remetido do brasil|despachado do brasil|expedido do brasil|ships from brazil|dispatches from brazil)\b/.test(text))return 'domestic';
  if(/\b(?:enviado|enviada|envio)\s+(?:por|pela|de|da)\s+amazon com br\b/.test(text) || /\bships from amazon com br\b/.test(text))return 'domestic';
  return 'unknown';
 }
 function rank(items) {
  const seen = new Set();
  return items.filter(item=>{
   const key = `${item.marketplace}:${identity(item.marketplace,item.url) || item.url.split('#')[0]}`;
   if (seen.has(key)) return false;
   seen.add(key); return true;
  }).sort((a,b)=>(b.sales || 0)-(a.sales || 0) || (a.price || Infinity)-(b.price || Infinity));
 }
 function recommend(items){
  const ranked=rank(items);if(!ranked.length)return ranked;
  const cheapest=[...ranked].filter(item=>Number.isFinite(item.price)&&item.price>0).sort((a,b)=>a.price-b.price)[0];
  return [...new Set([ranked[0],...(cheapest?[cheapest]:[]),...ranked])];
 }
 // Automatic runs prefer the cheapest exact-model listing, with sales as tie-breaker.
 function automaticCandidates(items,target){
  const price=item=>Number.isFinite(item.price)&&item.price>0?item.price:Infinity;
  const candidates=rank(items);
  if(!target)return candidates.sort((a,b)=>price(a)-price(b)||(b.sales||0)-(a.sales||0));
  const scores=new Map(candidates.map(item=>[item,offerSimilarity(item.title,target)]));
  return candidates.filter(item=>scores.get(item)>=45).sort((a,b)=>Math.floor(scores.get(b)/10)-Math.floor(scores.get(a)/10)||price(a)-price(b)||(b.rating||0)-(a.rating||0)||scores.get(b)-scores.get(a)||(b.sales||0)-(a.sales||0));
 }
 function familyCandidates(items,target){
  const family=globalThis.comparacelProductFamily;
  const compatible=item=>family?.sameProductFamily(target,{name:item.title,brand:target.brand_name||target.brandName||'',category:target.category});
  return rank(items).filter(item=>offerSimilarity(item.title,target)>=45||compatible(item)).sort((a,b)=>{
   const score=item=>offerSimilarity(item.title,target)+(offerCandidate(item.title,target)?100:0);
   return score(b)-score(a)||(a.price||Infinity)-(b.price||Infinity);
  });
 }
 function offerFamilyCandidate(title,target,actualBrand=''){
  if(markerConflict(title,target.product_name||target.name||''))return false;
  return offerCandidate(title,target,actualBrand)||Boolean(globalThis.comparacelProductFamily?.sameProductFamily(target,{name:title,brand:actualBrand||target.brand_name||target.brandName||'',category:target.category}));
 }
 const automaticCandidateLimit=5;
 function discoveryCandidates(items,target){
  const preferred=familyCandidates(items,target);
  const ids=new Set(preferred.map(item=>identity(item.marketplace,item.url)||item.url));
  // Other search results can be collected for their own catalog entry.
  // Compatibility with the original product is checked separately.
  const extra=rank(items).filter(item=>!ids.has(identity(item.marketplace,item.url)||item.url));
  return [...preferred,...extra];
 }
 function nextAutomaticCandidates(items,target,attempted=[],reuse=false){
  const seen=new Set(attempted);
  return (reuse?discoveryCandidates(items,target):familyCandidates(items,target)).filter(item=>!seen.has(identity(item.marketplace,item.url)||item.url)).slice(0,Math.max(0,automaticCandidateLimit-seen.size));
 }
 function missingAffiliateStores(target,stores=['mercado-livre','amazon']){
  return stores.filter(store=>!(target.links||[]).some(link=>{
   if(link.available===false||link.verified===false||link.marketplace!==store || !affiliate(store,link.product_url,identity(store,link.product_url)))return false;
   return store!=='amazon'||new URL(link.product_url).searchParams.get('tag')==='comparacel06-20';
  }));
 }
 function affiliate(marketplace, value, expectedId) {
  try {
   const url = new URL(value);
   if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
   if(marketplace==='shopee'){
    if(['s.shopee.com.br','shope.ee','shp.ee'].includes(url.hostname))return /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
    const actual=identity('shopee',value);if(!actual||(expectedId&&actual!==expectedId))return false;
    return /^an_\d+$/i.test(url.searchParams.get('utm_source')||'')||/^\d+$/.test(url.searchParams.get('affiliate_id')||'')||Boolean(url.searchParams.get('uls_trackid')&&/affiliat/i.test(url.searchParams.get('utm_medium')||''));
   }
   if (marketplace === 'mercado-livre') return url.hostname === 'meli.la' && /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname);
   if (marketplace === 'magalu')return ['magazinevoce.com.br','www.magazinevoce.com.br'].includes(url.hostname) && url.pathname.startsWith('/magazinecomparacel/') && identity('magalu',url.href)===expectedId;
   if (marketplace !== 'amazon') return false;
   return ['amazon.com.br','www.amazon.com.br'].includes(url.hostname) && Boolean(url.searchParams.get('tag')) && identity('amazon',url.href) === expectedId;
  } catch { return false; }
 }
 return { normalize, identity, listingMarkers, matches, offerCandidate, offerSimilarity, searchTerms, searchUrl, magaluProductUrl, magaluAffiliate, syncQueueIds, resumeQueueIds, affiliateCoverage, singleLinkProducts, listingCondition, shippingOrigin, rank, recommend, automaticCandidates, nextAutomaticCandidates, automaticCandidateLimit, discoveryCandidates, familyCandidates, offerFamilyCandidate, missingAffiliateStores, affiliate };
})();
