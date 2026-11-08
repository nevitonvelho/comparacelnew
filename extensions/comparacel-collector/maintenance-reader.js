/* global comparacelDiscovery, collectProduct, comparacelReadCondition */
globalThis.comparacelReadMaintenance = function () {
 const host=location.hostname,core=globalThis.comparacelDiscovery;
 const source=/(^|\.)kabum\.com\.br$/.test(host)?'kabum':/(^|\.)amazon\.com\.br$/.test(host)?'amazon':/(^|\.)mercadolivre\.com\.br$/.test(host)?'mercadolivre':/^(?:www\.)?(?:magazinevoce|magazineluiza)\.com\.br$/.test(host)?'magalu':/^(?:www\.)?shopee\.com\.br$/.test(host)?'shopee':null;
 if(!source||location.protocol!=='https:')throw new Error('Loja não suportada para conferência. Link preservado para revisão.');
 if(document.querySelector('#captchacharacters, #captcha, .g-recaptcha, form[action*="captcha"]')||/captcha|challenge|account-verification|az-request-verify|\/login/i.test(location.pathname))throw new Error('Conclua a verificação ou login da loja e continue.');
 const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
 const products=[];
 function visit(value){if(Array.isArray(value)){value.forEach(visit);return;}if(!value||typeof value!=='object')return;if([value['@type']].flat().includes('Product'))products.push(value);if(value['@graph'])visit(value['@graph']);}
 for(const script of document.querySelectorAll('script[type="application/ld+json"]'))try{visit(JSON.parse(script.textContent));}catch{/* Optional metadata. */}
 const structured=products.length===1?products[0]:products.find(p=>p.url&&new URL(p.url,location.href).pathname===location.pathname)||{};
 const title=clean(document.querySelector('#productTitle, .ui-pdp-title, [data-testid="heading-product-title"], h1')?.textContent||structured.name);
 if(!title)throw new Error('Página sem ficha de produto; nenhum link foi alterado.');
 const itemCondition=globalThis.comparacelReadCondition();
 if(source!=='kabum'){
  try{return {capture:globalThis.collectProduct(),itemCondition};}catch(error){
   // A missing price is not proof of sold-out stock, and must not hide an offer.
   const offers=[structured.offers].flat().filter(Boolean);
   const stock=clean(document.querySelector('#availability, .ui-pdp-stock-information, [data-testid="product-unavailable"], [data-testid="availability"]')?.textContent);
   const unavailable=offers.length===1&&/OutOfStock|SoldOut|Discontinued/i.test(offers[0].availability||'')||/atualmente indisponível|produto indisponível|anúncio pausado|anuncio pausado|estoque esgotado|não temos previsão/i.test(stock);
   if(!unavailable)throw error;
  }
 }
 const offers=[structured.offers].flat().filter(Boolean),offer=offers.length===1?offers[0]:null;
 const stock=clean(document.querySelector('[data-testid="product-unavailable"], #availability, .ui-pdp-stock-information, .unavailableText')?.textContent);
 const unavailable=Boolean(offer&&/OutOfStock|Discontinued|SoldOut/i.test(offer.availability||''))||/produto indisponível|atualmente indisponível|esgotado/i.test(stock);
 let price=null;
 if(!unavailable&&offer?.priceCurrency==='BRL'&&Number(offer.price)>0)price=Number(offer.price);
 if(source==='kabum'&&!unavailable&&!price){const raw=clean(document.querySelector('.finalPrice, [data-testid="price-value"]')?.textContent);const matches=[...raw.matchAll(/R\$\s*(\d[\d.]*,\d{2})/g)];if(matches.length===1)price=Number(matches[0][1].replaceAll('.','').replace(',','.'));}
 if(!unavailable&&(!Number.isFinite(price)||price<=0))throw new Error('Preço ou disponibilidade não confirmados. Link preservado.');
 const specs=[];
 const add=(name,value)=>{name=clean(name);value=clean(value);if(name&&value&&specs.length<200&&!specs.some(s=>s.name===name))specs.push({name:name.slice(0,200),value:value.slice(0,2000)});};
 for(const prop of [structured.additionalProperty].flat().filter(Boolean))add(prop.name,prop.value);
 for(const row of document.querySelectorAll('table tr, #technicalInfo tr')){const cells=row.querySelectorAll('th,td');if(cells.length>=2)add(cells[0].textContent,cells[1].textContent);}
 for(const [key,label] of [['model','Modelo'],['mpn','MPN'],['gtin13','EAN'],['gtin','GTIN']])if(structured[key])add(label,structured[key]);
 const brand=typeof structured.brand==='string'?structured.brand:structured.brand?.name||specs.find(s=>/^(marca|fabricante)$/i.test(s.name))?.value||'Genérico';
 const image=[structured.image].flat().filter(Boolean)[0];
 return {capture:{version:1,source,pageUrl:location.href,capturedAt:new Date().toISOString(),name:title.slice(0,300),brand:clean(brand).slice(0,120),description:clean(structured.description).slice(0,50000),imageUrl:typeof image==='string'?image:image?.url||document.querySelector('meta[property="og:image"]')?.content||'',specs,price,condition:'standard'},itemCondition:source==='kabum'&&/NewCondition/i.test(offer?.itemCondition||structured.itemCondition||'')?'new':itemCondition};
};
