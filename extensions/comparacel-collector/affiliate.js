// Executed in MAIN after a request to generate an affiliate link in the portal.
globalThis.comprarJogoGetAffiliateLink = async function (expectedUrl) {
 if (!['www.mercadolivre.com.br','mercadolivre.com.br','produto.mercadolivre.com.br'].includes(location.hostname)) throw new Error('Abra o produto no Mercado Livre com sua conta de afiliado conectada.');
 if (location.href !== expectedUrl) throw new Error('A página mudou. Leia o produto novamente antes de obter o link.');
 const visible=node=>Boolean(node?.getClientRects().length);
 const text=node=>String(node?.textContent || '').replace(/\s+/g,' ').trim();
 function validate(value) {
  try {const url=new URL(String(value || '').trim());return url.protocol==='https:' && url.hostname==='meli.la' && /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname) && !url.username && !url.password && !url.port ? url.href : null;} catch {return null;}
 }
 function hasAffiliateLink(panel){return [...panel.querySelectorAll('input, textarea, a[href], [data-clipboard-text], [data-copy]')].some(field=>validate(field.value)||validate(field.getAttribute?.('href'))||validate(field.getAttribute?.('data-clipboard-text'))||validate(field.getAttribute?.('data-copy')));}
 function panels() {
  return [...document.querySelectorAll('[role="dialog"], .andes-modal, .andes-modal-dialog, [role="tabpanel"], [data-testid*="affiliate"]')].filter(node=>visible(node) && (/gerar link|id de produto|afiliad|etiqueta|rastreamento|meli\.la\//i.test(text(node))||hasAffiliateLink(node)));
 }
 function affiliateShare() {
  const buttons=[...document.querySelectorAll('button, a, [role="button"]')].filter(node=>visible(node) && /^compartilhar(?: produto| link)?$/i.test(text(node) || node.getAttribute?.('aria-label')));
  return buttons.find(node=>{
   let parent=node.parentElement;
   for(let depth=0;parent && depth<7;depth++,parent=parent.parentElement){
    if(/^(BODY|MAIN|HTML)$/.test(parent.tagName))break;
    const content=text(parent);
    if(/afiliados|ganhos\s*\d*%/i.test(content) && /métricas|configurações|conferir ofertas|ganhos/i.test(content))return true;
   }
   return false;
  });
 }
 function closeOrdinaryShare() {
  for(const panel of document.querySelectorAll('[role="dialog"], .andes-modal, .andes-modal-dialog')) {
   if(!visible(panel) || hasAffiliateLink(panel) || !/compartilhe este produto/i.test(text(panel)))continue;
   const close=[...panel.querySelectorAll('button, [role="button"]')].find(node=>visible(node) && (/fechar|close/i.test(node.getAttribute?.('aria-label') || node.getAttribute?.('title') || '') || /andes-modal.*close/.test(node.className || '')));
   if(close)close.click();
  }
 }
 function read() {
  for(const panel of panels())for(const field of panel.querySelectorAll('input, textarea, a[href], [data-clipboard-text], [data-copy], [role="textbox"], p, code, span')) {
   if(!visible(field))continue;
   const value=validate(field.value) || validate(field.getAttribute?.('data-clipboard-text')) || validate(field.getAttribute?.('data-copy')) || validate(field.getAttribute?.('href')) || validate(text(field));
   if(value)return value;
  }
  return null;
 }
 let copied=null,restoreClipboard=null,attempts=0,lastCopyAt=0;
 const capture=event=>{
  const active=document.activeElement;
  const selected=typeof active?.value==='string'?active.value.slice(active.selectionStart || 0,active.selectionEnd ?? active.value.length):String(globalThis.getSelection?.() || '');
  copied=validate(event.clipboardData?.getData('text/plain') || selected) || copied;
 };
 // Observe this portal's copy action; never read the user's existing clipboard.
 const clipboard=globalThis.navigator?.clipboard;
 if(clipboard){
  const descriptor=Object.getOwnPropertyDescriptor(clipboard,'writeText');
  const original=clipboard.writeText?.bind(clipboard);
  try {
   Object.defineProperty(clipboard,'writeText',{configurable:true,value:async value=>{const valid=validate(value);if(valid)copied=valid;else if(original)return original(value);}});
   restoreClipboard=()=>{if(descriptor)Object.defineProperty(clipboard,'writeText',descriptor);else delete clipboard.writeText;};
  }catch{/* An exposed link or a copy event may still supply the value. */}
 }
 document.addEventListener?.('copy',capture);
 try {
  if(!panels().length){
   closeOrdinaryShare();
   let share=affiliateShare();const toolbarDeadline=Date.now()+12000;
   while(!share&&!panels().length&&Date.now()<toolbarDeadline){if(location.href!==expectedUrl)throw new Error('A página mudou enquanto os controles de afiliados carregavam.');await new Promise(resolve=>setTimeout(resolve,250));share=affiliateShare();}
   if(!share&&!panels().length){const error=new Error('O anúncio não disponibilizou o botão de afiliados. Nenhum link foi obtido; seguindo para outro candidato.');error.code='AFFILIATE_UNAVAILABLE';throw error;}
   share?.click();
  }
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
   if(location.href!==expectedUrl)throw new Error('A página mudou durante a geração do afiliado. Confira o anúncio e continue.');
   const value=read();if(value)return value;
   if(copied)return copied;
   const button=panels().flatMap(panel=>[...panel.querySelectorAll('button, a, [role="button"]')]).find(node=>visible(node) && /^(?:copiar(?: link| link de afiliado| link de produto)?|gerar link)$/i.test(text(node) || node.getAttribute?.('aria-label')));
   if(button && attempts<3 && (!lastCopyAt || Date.now()-lastCopyAt>=2500)){button.click();attempts++;lastCopyAt=Date.now();}
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error('Não consegui obter o afiliado do Mercado Livre. Na aba aberta, confira a conta e a etiqueta no painel Compartilhar, gere o link e clique em Continuar.');
 }finally{document.removeEventListener?.('copy',capture);restoreClipboard?.();}
};
