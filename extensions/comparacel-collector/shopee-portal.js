// MAIN world, only on the authenticated Shopee affiliate portal. The portal's
// own client supplies its session/security headers; no cookie or token is read.
(() => {
 if(globalThis.comparacelShopeePortalVersion==='1.13.1')return;
 const host='affiliate.shopee.com.br';
 const fail=message=>{const error=new Error(message);if(/login|conta de afiliado/i.test(message))error.code='SHOPEE_LOGIN_REQUIRED';else if(/interface.*mudou|operação não está disponível/i.test(message))error.code='SHOPEE_PORTAL_CHANGED';throw error;};
 const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
 const id=value=>/^\d{1,18}$/.test(String(value))?String(value):null;
 let runtime;
 function api(path){
  if(location.protocol!=='https:'||location.hostname!==host)fail('Abra o portal de afiliados da Shopee.');
  if(/login|auth|captcha|verify/i.test(location.pathname))fail('Faça login na conta de afiliado da Shopee e conclua a verificação para continuar.');
  if(!runtime){
   const chunks=globalThis.webpackChunkaffiliate_network;
   if(!chunks?.push)fail('O portal da Shopee ainda não carregou. Faça login e tente novamente.');
   chunks.push([['comparacel-shopee-reader-'+Date.now()],{},require=>{runtime=require;}]);
  }
  const entry=Object.entries(runtime?.m||{}).find(([,factory])=>Function.prototype.toString.call(factory).includes('"/offer/product/list"'));
  if(!entry)fail('A interface do portal da Shopee mudou. Nenhum link foi salvo.');
  const exports=runtime(entry[0]);
  const fn=Object.values(exports).find(value=>typeof value==='function'&&Function.prototype.toString.call(value).includes(JSON.stringify(path)));
  if(!fn)fail('A operação não está disponível no portal da Shopee. Nenhum link foi salvo.');
  return fn;
 }
 async function request(path,args){
  let result;
  try{result=await api(path)(args);}catch(error){
   if(error.code==='SHOPEE_LOGIN_REQUIRED'||error.code==='SHOPEE_PORTAL_CHANGED')throw error;
   if([401,403].includes(error.response?.status??error.status))fail('Faça login na conta de afiliado da Shopee e conclua a verificação para continuar.');
   throw error;
  }
  if(typeof result==='string')try{result=JSON.parse(result);}catch{fail('O portal da Shopee retornou dados inválidos.');}
  if(!result||typeof result!=='object')fail('Não foi possível ler a resposta da Shopee.');
  const code=result.code??result.error_code??0;
  if(code!==0&&code!=='0')fail('O portal da Shopee recusou a consulta. Faça login na conta de afiliado ou conclua a verificação e tente novamente.');
  if(!result.data||typeof result.data!=='object')fail('Faça login no portal de afiliados da Shopee para consultar os produtos.');
  return result.data;
 }
 function retail(value){
  try{const u=new URL(value);if(u.protocol!=='https:'||!['shopee.com.br','www.shopee.com.br'].includes(u.hostname)||u.username||u.password||u.port)return null;
   const match=u.pathname.match(/\/product\/(\d+)\/(\d+)(?:\/|$)/)||u.pathname.match(/-i\.(\d+)\.(\d+)(?:\/|$)/);
   return match?{url:`https://shopee.com.br/product/${match[1]}/${match[2]}`,shop:match[1],item:match[2],externalId:`SHP${match[1]}-${match[2]}`}:null;
  }catch{return null;}
 }
 function tracked(value,expected){
  const listing=retail(value);if(!listing||listing.externalId!==expected)return false;
  const query=new URL(value).searchParams;
  return /^an_\d+$/i.test(query.get('utm_source')||'')||/^\d+$/.test(query.get('affiliate_id')||'')||Boolean(query.get('uls_trackid')&&/affiliat/i.test(query.get('utm_medium')||''));
 }
 let selected;
 globalThis.comparacelShopeeSearch=async function(terms){
  if(location.pathname!=='/offer/product_offer'&&location.pathname!=='/offer/product_offer/')fail('Abra a busca de ofertas de produtos da Shopee.');
  const data=await request('/offer/product/list',{listType:0,keyword:clean(terms).slice(0,200),sortType:1,pageOffset:0,pageLimit:40});
  if(!Array.isArray(data.list))fail('A Shopee não retornou uma lista de produtos reconhecida.');
  return data.list.flatMap(item=>{
   const card=item.batch_item_for_item_card_full||item;
   const listing=retail(item.item_link||item.product_link);if(!listing||listing.item!==id(item.item_id||card.itemid)||item.disabled)return [];
   const title=clean(item.item_name||card.name);if(!title)return [];
   return [{marketplace:'shopee',title:title.slice(0,300),url:listing.url,portalUrl:`https://${host}/offer/product_offer/${listing.item}`,price:Number.isFinite(Number(item.price))&&Number(item.price)>0?Number(item.price)/100000:null,sales:Number(item.sales)||null,condition:'unknown',shipping:'unknown'}];
  });
 };
 globalThis.comparacelShopeeCollect=async function(){
  const itemId=location.pathname.match(/^\/offer\/product_offer\/(\d+)\/?$/)?.[1];
  if(!itemId)fail('Abra os detalhes do produto no portal de afiliados da Shopee.');
  selected=null;
  const data=await request('/offer/product',itemId),item=data.batch_item_for_item_card_full;
  const listing=retail(data.product_link);
  if(!item||!listing||listing.item!==itemId||String(data.item_id)!==itemId||(item.itemid!==undefined&&String(item.itemid)!==itemId)||(item.shopid!==undefined&&String(item.shopid)!==listing.shop))fail('A Shopee retornou outro anúncio. Nenhuma oferta foi salva.');
  const name=clean(item.name);if(!name)fail('A Shopee não informou o nome do produto.');
  // Read the portal's displayed price, never commission amounts or a range.
  if(clean(document.querySelector('.detail-info .name')?.textContent)!==name||retail(document.querySelector('.view-product')?.href)?.externalId!==listing.externalId)fail('Aguarde os detalhes do anúncio Shopee terminarem de carregar.');
  const priceNode=document.querySelector('.ItemCardPrice__wrap');
  const raw=clean(priceNode?.textContent);
  if(!priceNode?.getClientRects().length||/\d\s*[-–]\s*(?:R\$)?\s*\d/.test(raw))fail('Preço com variações ou indisponível no portal da Shopee. Abra uma oferta com preço individual confirmado.');
  const prices=[...raw.matchAll(/(?:R\$\s*)?(\d[\d.]*,\d{2})/g)];
  if(prices.length!==1)fail('Não consegui confirmar um preço individual no portal da Shopee.');
  if((item.price_min!==undefined&&item.price_max!==undefined&&Number(item.price_min)!==Number(item.price_max))||(Array.isArray(item.price)&&item.price.length===2&&Number(item.price[0])!==Number(item.price[1])))fail('A oferta possui uma faixa de preços. Nenhum preço de variação foi assumido.');
  const price=Number(prices[0][1].replaceAll('.','').replace(',','.'));
  if(!(price>0)||item.stock===0||item.stock==='0')fail('Oferta Shopee sem preço confirmado ou sem estoque.');
  const condition=/used|usado|usada|seminovo|recondicionado/i.test(name+' '+String(item.condition))?'used':item.condition===1||item.condition==='1'||/^(new|novo|nova)$/i.test(String(item.condition))?'new':item.condition===2||item.condition==='2'||/used|usado|recondicionado/i.test(name+' '+String(item.condition))?'used':'unknown';
  const shipping=item.cb_option===true?'international':'unknown';
  const imageNode=document.querySelector('.offer-img');let imageUrl='';
  try{const image=new URL(imageNode?.src);if(item.image&&image.protocol==='https:')imageUrl=image.href;}catch{/* Optional image. */}
  const brand=clean(typeof item.brand_name==='string'?item.brand_name:typeof item.brand==='string'?item.brand:'');const specs=[];
  if(brand)specs.push({name:'Marca',value:brand});
  selected={listing,condition,shipping,affiliateUrl:tracked(data.long_link,listing.externalId)?data.long_link:null};
  return {version:1,source:'shopee',pageUrl:listing.url,capturedAt:new Date().toISOString(),name:name.slice(0,300),price,condition:'standard',brand:brand||'Genérico',description:'',imageUrl,specs};
 };
 globalThis.comparacelShopeeCondition=()=>selected?.condition||'unknown';
 globalThis.comparacelShopeeShipping=()=>selected?.shipping||'unknown';
 globalThis.comparacelShopeeAffiliate=expectedUrl=>{
  const expected=retail(expectedUrl);const current=location.pathname.match(/^\/offer\/product_offer\/(\d+)\/?$/)?.[1];
  if(!selected||!expected||current!==expected.item||expected.externalId!==selected.listing.externalId||!tracked(selected.affiliateUrl,expected.externalId))fail('O portal da Shopee não forneceu um link completo de afiliado para este anúncio. Nenhum link foi inventado ou salvo.');
  return selected.affiliateUrl;
 };
 globalThis.comparacelShopeePortalVersion='1.13.1';
})();
