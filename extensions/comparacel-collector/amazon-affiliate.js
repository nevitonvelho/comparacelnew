// Executed in MAIN only for Amazon so the portal's own copy action can be read.
globalThis.comprarJogoGetAmazonAffiliateLink = async function (expectedUrl, expectedTag = 'comparacel06-20') {
 if (!['amazon.com.br','www.amazon.com.br'].includes(location.hostname) || location.href!==expectedUrl)throw new Error('A página mudou. Abra novamente o produto da Amazon.');
 const core={
  identity:(_source,value)=>{try{const u=new URL(value);return u.protocol==='https:' && ['amazon.com.br','www.amazon.com.br'].includes(u.hostname) && !u.username && !u.password && !u.port ? u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i)?.[1].toUpperCase():null;}catch{return null;}},
  affiliate:(_source,value)=>{try{return Boolean(new URL(value).searchParams.get('tag')?.trim());}catch{return false;}}
 };
 const expectedId=core.identity('amazon',expectedUrl);
 if(!expectedId)throw new Error('Abra a página individual do produto da Amazon.');
 const visible=node=>Boolean(node && node.getClientRects().length);
 const text=node=>String(node?.textContent || '').replace(/\s+/g,' ').trim();
 // Buying choices cover the SiteStripe controls; dismiss only that drawer.
 const drawer=document.querySelector('#all-offers-display-scroller, #aod-container');
 if(visible(drawer)){
  const close=document.querySelector('#aod-close [data-action="close-all-offers-display"], #aod-close [role="button"], [data-action="close-all-offers-display"]');
  if(visible(close))close.click();
 }
 let rejectedTag=null;
 const tagMatches=value=>{try{const tag=new URL(value).searchParams.get('tag');if(tag!==expectedTag){if(tag)rejectedTag=tag;return false;}return true;}catch{return false;}};
 const fullLink=value=>tagMatches(value) && core.identity('amazon',value)===expectedId && core.affiliate('amazon',value,expectedId);
 let stripe=document.querySelector('#amzn-assoc-stripe, #amzn-ss-wrap, #amzn-ss, [id*="sitestripe" i]');
 function roots(){
  return [...new Set([stripe,document.querySelector('#amzn-ss-text-link-popover'),document.querySelector('#amzn-ss-popover'),...document.querySelectorAll('.a-popover, [role="dialog"], [role="tooltip"]')])].filter(root=>visible(root) && (root===stripe || /amzn-ss|sitestripe/i.test(root.id || '') || root.querySelector('[id*="amzn-ss"]') || /compartilhar links de afiliados|share affiliate links/i.test(text(root))));
 }
 const stripeDeadline=Date.now()+12000;
 while(!visible(stripe)&&!roots().length&&Date.now()<stripeDeadline){if(location.href!==expectedUrl)throw new Error('A página mudou durante o carregamento do SiteStripe.');await new Promise(resolve=>setTimeout(resolve,250));stripe=document.querySelector('#amzn-assoc-stripe, #amzn-ss-wrap, #amzn-ss, [id*="sitestripe" i]');}
 if(!visible(stripe) && !roots().length)throw new Error('Entre na Amazon com sua conta de Associados e ative o SiteStripe. Depois continue.');
 function read(){
  for(const root of roots()){
   for(const field of root.querySelectorAll('textarea, input[type="text"], input:not([type]), [data-clipboard-text]')){
    const value=String(field.value || field.getAttribute('data-clipboard-text') || '').trim();
    if(visible(field) && fullLink(value))return value;
   }
  }
  return null;
 }
 function chooseFull(){
  for(const root of roots())for(const radio of root.querySelectorAll('input[type="radio"]')){
   const label=[...radio.labels || []].map(text).join(' ') || text(radio.closest('label, .a-radio') || radio.parentElement);
   if(/link completo|link longo|full link|long link/i.test(label) || /^(?:full|long|longlink)$/i.test(radio.value)){
    if(!radio.checked){radio.click();return false;}
    return true;
   }
  }
  return true;
 }
 let copied=null,copyAttempts=0,lastCopyAt=0,opened=false,restoreClipboard=null;
 const captureCopy=event=>{
  const active=document.activeElement;
  const selected=typeof active?.value==='string'?active.value.slice(active.selectionStart || 0,active.selectionEnd ?? active.value.length):String(globalThis.getSelection?.() || '');
  const value=event.clipboardData?.getData('text/plain') || selected;
  if(value && fullLink(value))copied=value;
 };
 // Capture only this portal copy, without reading the user's existing clipboard.
 const clipboard=navigator.clipboard;
 if(clipboard){
  const descriptor=Object.getOwnPropertyDescriptor(clipboard,'writeText');
  const originalWrite=clipboard.writeText?.bind(clipboard);
  try{
   Object.defineProperty(clipboard,'writeText',{configurable:true,value:async(value)=>{if(fullLink(String(value)))copied=String(value);else if(originalWrite)return originalWrite(value);}});
   restoreClipboard=()=>{if(descriptor)Object.defineProperty(clipboard,'writeText',descriptor);else delete clipboard.writeText;};
  }catch{/* The copy event or an exposed link field can still supply the URL. */}
 }
 document.addEventListener('copy',captureCopy);
 const deadline=Date.now()+30000;
 try{
  while(Date.now()<deadline){
   if(location.href!==expectedUrl)throw new Error('A página mudou durante a geração do link da Amazon.');
   const fullSelected=chooseFull();
   if(copied)return copied;
   const panels=roots();
   const copyButton=panels.flatMap(root=>[...root.querySelectorAll('button, a, input[type="button"], [role="button"]')]).find(node=>visible(node) && /copiar link de associado|copiar link de afiliado|copy affiliate link|copy associate link/i.test(text(node) || node.value));
   // Prefer the portal's copy action over a field left over from an older generation.
   {const value=read();if(value)return value;}
   if(copyButton && fullSelected && copyAttempts<3 && (!lastCopyAt || Date.now()-lastCopyAt>=2000)){copyButton.click();copyAttempts++;lastCopyAt=Date.now();}
   if(!opened && !copyButton){
    const button=document.querySelector('#amzn-ss-text-link, #amzn-ss-get-link-button') || (stripe && [...stripe.querySelectorAll('button, a, [role="button"]')].find(node=>visible(node) && /^(texto|text|obter link|get link)$/i.test(text(node))));
    if(visible(button)){button.click();opened=true;}
   }
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(rejectedTag)throw new Error(`O SiteStripe gerou a tag ${rejectedTag}, mas a tag exigida é ${expectedTag}. Selecione esse ID de rastreamento na Amazon e gere o link novamente. Nenhum link com tag antiga foi aceito.`);
  throw new Error('Não consegui obter o link completo. No SiteStripe, selecione Link completo e use Copiar link de associado; depois tente novamente.');
 }finally{document.removeEventListener('copy',captureCopy);restoreClipboard?.();}
};
