<script lang="ts">
 import {onMount} from 'svelte';
 import {categoryNames,money,type Product} from '../../../../lib/product-model';
 import type {Listing,ListingCard,ListingQuery} from '../../../../lib/catalog-listing';
 import {storeLogo} from '../../lib/catalog-ui';
 import {choose,selection,initSession} from '../../lib/session-store';
 import LibraryButton from './LibraryButton.svelte';
 import Icon from './Icon.svelte';
 export let data:any;export let settings:any;export let pagination:any[]=[];export let editorial:any=null;

 const fixedCategory=data.defaultCategory&&data.defaultCategory!=='todas'?data.defaultCategory:'';
 const fixedBrand=data.defaultBrand||'';
 let listing:Listing=data.listing;
 let products:ListingCard[]=listing.products;
 let q=data.query?.q||'',category=fixedCategory||data.query?.category||'',brands:string[]=[...(data.query?.brands||[])],stores:string[]=[...(data.query?.stores||[])];
 let min:string=data.query?.min!=null?String(data.query.min):'',max:string=data.query?.max!=null?String(data.query.max):'';
 let multiStore=Boolean(data.query?.multiStore),sort:NonNullable<ListingQuery['sort']>=data.query?.sort||'relevance';
 let loading=false,error='',sheet=false,brandSearch='',allBrands=false;
 let timer:ReturnType<typeof setTimeout>|undefined;let controller:AbortController|null=null;let version=0;

 const names:Record<string,string>=Object.fromEntries((settings?.categories||[]).map((c:any)=>[c.id,c.name]));
 const label=(id:string)=>names[id]||categoryNames[id]||(id.charAt(0).toUpperCase()+id.slice(1)).replace(/-/g,' ');
 $: heading=data.heading||(fixedBrand?'Produtos '+fixedBrand:category?label(category):'Todos os produtos');
 $: brandOptions=listing.facets.brands.filter(f=>!brandSearch||f.value.toLocaleLowerCase('pt-BR').includes(brandSearch.toLocaleLowerCase('pt-BR')));
 $: shownBrands=allBrands||brandSearch?brandOptions:[...brandOptions.filter(f=>brands.includes(f.value)),...brandOptions.filter(f=>!brands.includes(f.value))].slice(0,8);
 $: chips=[
  ...(q?[{key:'q',text:`“${q}”`}]:[]),
  ...(!fixedCategory&&category?[{key:'category',text:label(category)}]:[]),
  ...brands.filter(b=>b!==fixedBrand).map(b=>({key:'brand:'+b,text:b})),
  ...stores.map(s=>({key:'store:'+s,text:s})),
  ...(min||max?[{key:'price',text:min&&max?`${money(Number(min))} – ${money(Number(max))}`:min?`a partir de ${money(Number(min))}`:`até ${money(Number(max))}`}]:[]),
  ...(multiStore?[{key:'multi',text:'Em 2 ou mais lojas'}]:[]),
 ];
 $: filtered=chips.length>0||sort!=='relevance';

 onMount(initSession);

 function params(page=1){
  const p=new URLSearchParams();
  if(q.trim())p.set('q',q.trim());
  if(category)p.set('categoria',category);
  if(brands.length)p.set('marca',brands.join(','));
  if(stores.length)p.set('loja',stores.join(','));
  if(min)p.set('min',min);if(max)p.set('max',max);
  if(multiStore)p.set('lojas','2');
  if(sort!=='relevance')p.set('ordem',sort);
  if(page>1)p.set('pagina',String(page));
  return p;
 }
 function syncUrl(){
  const p=params();if(fixedCategory)p.delete('categoria');
  if(fixedBrand&&brands.length===1&&brands[0]===fixedBrand)p.delete('marca');
  const query=p.toString();history.replaceState(history.state,'',location.pathname+(query?'?'+query:''));
 }
 async function load(append=false){
  const current=++version;controller?.abort();controller=new AbortController();loading=true;error='';
  try{
   const response=await fetch('/api/catalog/list?'+params(append?listing.page+1:1),{signal:controller.signal});
   if(!response.ok)throw Error();
   const next:Listing=await response.json();
   if(current!==version)return;
   listing=next;products=append?[...products,...next.products]:next.products;
   if(!append)syncUrl();
  }catch(e){if((e as Error).name!=='AbortError'&&current===version)error='Não foi possível atualizar os produtos. Tente novamente.';}
  finally{if(current===version)loading=false;}
 }
 function apply(){clearTimeout(timer);void load();}
 function typed(){clearTimeout(timer);timer=setTimeout(apply,300);}
 function toggle(list:string[],value:string){return list.includes(value)?list.filter(v=>v!==value):[...list,value];}
 function remove(key:string){
  if(key==='q')q='';else if(key==='category')category='';else if(key==='price'){min='';max='';}else if(key==='multi')multiStore=false;
  else if(key.startsWith('brand:'))brands=brands.filter(b=>b!==key.slice(6));else if(key.startsWith('store:'))stores=stores.filter(s=>s!==key.slice(6));
  apply();
 }
 function clearAll(){q='';if(!fixedCategory)category='';brands=fixedBrand?[fixedBrand]:[];stores=[];min='';max='';multiStore=false;sort='relevance';apply();}
 function priceRange(from:number|null,to:number|null){min=from==null?'':String(from);max=to==null?'':String(to);apply();}
 $: ranges=(()=>{const steps=listing.facets.price?.steps||[];if(!steps.length)return [];const edges=[null,...steps,null];return edges.slice(0,-1).map((from,i)=>[from,edges[i+1]]) as [number|null,number|null][];})();
 const rangeText=(r:[number|null,number|null])=>r[0]==null?`Até ${money(r[1]!)}`:r[1]==null?`Acima de ${money(r[0])}`:`${money(r[0])} a ${money(r[1])}`;
</script>

<header class="cb-head">
 <nav class="cb-crumbs" aria-label="Caminho da página"><a href="/">Início</a><span>›</span>{#if fixedCategory||fixedBrand}<a href="/catalogo">Catálogo</a><span>›</span><span>{fixedBrand||label(fixedCategory)}</span>{:else}<span>Catálogo</span>{/if}</nav>
 <h1>{heading}</h1>
 <p>Compare preços de várias lojas e as fichas técnicas antes de escolher.</p>
</header>

<div class="cb-layout">
 <aside class="cb-filters" class:is-open={sheet} aria-label="Filtros">
  <div class="cb-sheet-head"><strong>Filtros</strong><button type="button" class="cb-icon-btn" aria-label="Fechar filtros" onclick={()=>sheet=false}><Icon name="close" size={20}/></button></div>
  <div class="cb-sheet-body">
   {#if listing.facets.categories.length>1||!fixedCategory}
    <section class="cb-group"><h2>Categoria</h2>
     {#if fixedCategory}
      <a class="cb-link is-current" href={'/'+fixedCategory}>{label(fixedCategory)}</a>
      {#each listing.facets.categories.filter(f=>f.value!==fixedCategory).slice(0,8) as f}<a class="cb-link" href={'/'+f.value}>{label(f.value)}</a>{/each}
      <a class="cb-link cb-more" href="/catalogo">Ver todas as categorias</a>
     {:else}
      <label class="cb-option"><input type="radio" name="cb-category" checked={!category} onchange={()=>{category='';apply();}}/><span>Todas</span></label>
      {#each listing.facets.categories.slice(0,12) as f}<label class="cb-option"><input type="radio" name="cb-category" checked={category===f.value} onchange={()=>{category=f.value;apply();}}/><span>{label(f.value)}</span><small>{f.count}</small></label>{/each}
     {/if}
    </section>
   {/if}
   {#if !fixedBrand&&listing.facets.brands.length}
    <section class="cb-group"><h2>Marca</h2>
     {#if listing.facets.brands.length>8}<input class="cb-mini-search" type="search" placeholder="Buscar marca" aria-label="Buscar marca" bind:value={brandSearch}/>{/if}
     <div class="cb-options" class:is-scroll={allBrands||brandSearch}>
      {#each shownBrands as f (f.value)}<label class="cb-option"><input type="checkbox" checked={brands.includes(f.value)} onchange={()=>{brands=toggle(brands,f.value);apply();}}/><span>{f.value}</span><small>{f.count}</small></label>{/each}
     </div>
     {#if !brandSearch&&listing.facets.brands.length>8}<button type="button" class="cb-more" onclick={()=>allBrands=!allBrands}>{allBrands?'Mostrar menos':`Ver todas (${listing.facets.brands.length})`}</button>{/if}
    </section>
   {/if}
   {#if listing.facets.stores.length}
    <section class="cb-group"><h2>Loja</h2>
     {#each listing.facets.stores.slice(0,10) as f (f.value)}<label class="cb-option"><input type="checkbox" checked={stores.includes(f.value)} onchange={()=>{stores=toggle(stores,f.value);apply();}}/>{#if storeLogo(f.value)}<img src={storeLogo(f.value)} alt="" width="40" height="16" loading="lazy"/>{/if}<span>{f.value}</span><small>{f.count}</small></label>{/each}
    </section>
   {/if}
   <section class="cb-group"><h2>Preço</h2>
    {#each ranges as r}<button type="button" class="cb-range" class:is-active={String(r[0]??'')===min&&String(r[1]??'')===max} onclick={()=>priceRange(r[0],r[1])}>{rangeText(r)}</button>{/each}
    <form class="cb-price" onsubmit={(e)=>{e.preventDefault();apply();}}>
     <label><span class="sr-only">Preço mínimo</span><input type="number" inputmode="numeric" min="0" placeholder="Mín." bind:value={min}/></label>
     <span>–</span>
     <label><span class="sr-only">Preço máximo</span><input type="number" inputmode="numeric" min="0" placeholder="Máx." bind:value={max}/></label>
     <button type="submit" class="cb-icon-btn" aria-label="Aplicar faixa de preço"><Icon name="arrow" size={16}/></button>
    </form>
   </section>
   <section class="cb-group"><label class="cb-switch"><input type="checkbox" class="toggle toggle-primary toggle-sm" bind:checked={multiStore} onchange={apply}/><span>Só produtos em 2 ou mais lojas</span></label></section>
  </div>
  <div class="cb-sheet-foot"><button type="button" class="btn cb-clear" onclick={clearAll}>Limpar</button><button type="button" class="btn btn-primary" onclick={()=>sheet=false}>Ver {listing.total.toLocaleString('pt-BR')} produtos</button></div>
 </aside>
 {#if sheet}<button type="button" class="cb-backdrop" aria-label="Fechar filtros" onclick={()=>sheet=false}></button>{/if}

 <section class="cb-results" aria-busy={loading}>
  <div class="cb-toolbar">
   <div class="cb-search"><Icon name="search" size={18}/><input type="search" placeholder={fixedCategory?`Buscar em ${label(fixedCategory).toLocaleLowerCase('pt-BR')}`:'Buscar produto ou marca'} aria-label="Buscar nos resultados" bind:value={q} oninput={typed}/></div>
   <button type="button" class="btn cb-filter-btn" onclick={()=>sheet=true}><Icon name="menu" size={17}/>Filtros{#if chips.length}<span class="cb-badge">{chips.length}</span>{/if}</button>
   <label class="cb-sort"><span>Ordenar</span><select bind:value={sort} onchange={apply}><option value="relevance">Mais relevantes</option><option value="price">Menor preço</option><option value="price-desc">Maior preço</option><option value="stores">Mais lojas</option><option value="name">Nome A–Z</option></select></label>
  </div>
  <div class="cb-summary">
   <p role="status"><strong>{listing.total.toLocaleString('pt-BR')}</strong> {listing.total===1?'produto':'produtos'}{loading?' · atualizando…':''}</p>
   {#if chips.length}<div class="cb-chips">{#each chips as chip (chip.key)}<button type="button" class="cb-chip" onclick={()=>remove(chip.key)} aria-label={'Remover filtro '+chip.text}>{chip.text}<Icon name="close" size={13}/></button>{/each}<button type="button" class="cb-chip-clear" onclick={clearAll}>Limpar filtros</button></div>{/if}
  </div>
  {#if error}<p class="cb-error" role="alert">{error} <button type="button" onclick={apply}>Tentar de novo</button></p>{/if}
  {#if products.length}
   <div class="cb-grid" class:is-loading={loading}>
    {#each products as p (p.id)}
     {@const selected=$selection.includes(p.id)}
     <article class="cb-card" data-product-id={p.id}>
      <a class="cb-photo" href={'/produto/'+p.slug} aria-label={'Ver '+p.name}>{#if p.imageUrl}<img src={p.imageUrl} alt={p.imageAlt||p.name} width="200" height="170" loading="lazy" decoding="async"/>{/if}</a>
      <div class="cb-fav"><LibraryButton ids={[p.id]} compact/></div>
      <span class="cb-brand">{p.brand}</span>
      <h3 class="cb-name"><a href={'/produto/'+p.slug} title={p.name}>{p.name}</a></h3>
      <div class="cb-amount">{#if p.price!=null}<small>{p.storeCount>1?'A partir de':'Melhor preço'}</small><b>{money(p.price)}</b>{:else}<b class="is-muted">Consultar</b>{/if}</div>
      <span class="cb-stores">{#if p.storeCount>1}em {p.storeCount} lojas{:else if p.offer}{p.offer.store}{/if}{#if p.offer?.priceCondition==='pix'}<em> · no Pix</em>{/if}</span>
      <div class="cb-actions">
       {#if p.offer}<a class="btn cb-buy" data-affiliate-link data-analytics-view="offer_view" data-product-id={p.id} data-product-name={p.name} data-offer-id={p.offer.id} data-merchant={p.offer.store} data-button-position="product_card" href={p.offer.url} target="_blank" rel="sponsored noopener noreferrer">Ver oferta</a>{/if}
       <button type="button" class="cb-compare" class:is-selected={selected} aria-pressed={selected} aria-label={(selected?'Remover da comparação: ':'Comparar: ')+p.name} title={selected?'Na comparação':'Comparar'} onclick={()=>choose(p as unknown as Product,products as unknown as Product[])}><Icon name={selected?'check':'compare'} size={17}/></button>
      </div>
     </article>
    {/each}
   </div>
  {:else if !loading}
   <div class="cb-empty"><Icon name="search" size={28}/><h2>Nenhum produto encontrado</h2><p>Tente outro nome ou remova algum filtro.</p>{#if chips.length}<button type="button" class="btn btn-primary" onclick={clearAll}>Limpar filtros</button>{/if}</div>
  {/if}
  {#if listing.page<listing.pages}<button type="button" class="btn cb-more-btn" disabled={loading} onclick={()=>load(true)}>{loading?'Carregando…':`Mostrar mais (${(listing.total-products.length).toLocaleString('pt-BR')} restantes)`}</button>{/if}
  {#if pagination.length&&!filtered}<nav class="catalog-pagination cb-pages" aria-label="Páginas da categoria">{#each pagination as item}<a class="btn" href={item.href} aria-current={item.current?'page':undefined}>{item.label}</a>{/each}</nav>{/if}
 </section>
</div>
{#if editorial}<section class="editorial-copy cb-editorial"><h2>{editorial.heading}</h2>{#each editorial.paragraphs as paragraph}<p>{paragraph}</p>{/each}<a href="/comparar">Escolher dois produtos para comparar</a> · <a href="/comunidade">Ver comparações de produtos</a></section>{/if}

<style>
 .cb-head{padding:20px 0 8px}
 .cb-crumbs{display:flex;flex-wrap:wrap;gap:8px;font-size:13px;color:#6a6875;margin-bottom:10px}.cb-crumbs a{color:#6a6875}.cb-crumbs a:hover{color:#5702e1}
 .cb-head h1{margin:0;font-size:clamp(26px,2.6vw,34px);line-height:1.15;letter-spacing:-1px;font-weight:800;color:#0b0a12}
 .cb-head p{margin:6px 0 0;font-size:15px;color:#6a6875}
 .cb-layout{display:grid;grid-template-columns:250px minmax(0,1fr);gap:28px;align-items:start;padding:18px 0 40px}
 .cb-filters{position:sticky;top:16px;max-height:calc(100dvh - 32px);overflow-y:auto;background:#fff;border:1px solid #eae8f0;border-radius:16px;padding:6px 16px 10px}
 .cb-sheet-head,.cb-sheet-foot{display:none}
 .cb-group{padding:14px 0;border-bottom:1px solid #f0eef5}.cb-group:last-child{border-bottom:0}
 .cb-group h2{margin:0 0 10px;font-size:14px;font-weight:800;color:#0b0a12}
 .cb-option{display:flex;align-items:center;gap:9px;min-height:34px;font-size:14px;color:#2a2833;cursor:pointer}
 .cb-option input{width:17px;height:17px;accent-color:#5702e1;flex-shrink:0}
 .cb-option span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .cb-option small{font-size:12px;color:#8a8794;font-variant-numeric:tabular-nums}
 .cb-option img{width:40px;height:16px;object-fit:contain;object-position:left}
 .cb-options.is-scroll{max-height:260px;overflow-y:auto}
 .cb-mini-search{width:100%;height:36px;margin-bottom:8px;padding:0 10px;border:1px solid #e3dff0;border-radius:9px;font-size:13px}
 .cb-more{margin-top:6px;padding:0;border:0;background:none;font-size:13px;font-weight:700;color:#5702e1;cursor:pointer}
 .cb-link,.cb-link:visited{display:block;padding:6px 0;font-size:14px;color:#2a2833}.cb-link:hover{color:#5702e1}.cb-link.is-current{font-weight:800;color:#5702e1}
 .cb-range{display:block;width:100%;text-align:left;min-height:34px;padding:0 10px;margin-bottom:4px;border:1px solid transparent;border-radius:9px;background:#f7f6fa;font-size:13px;color:#2a2833;cursor:pointer}
 .cb-range:hover,.cb-range.is-active{border-color:#c9a7ff;background:#f2ebff;color:#4500b5}
 .cb-price{display:flex;align-items:center;gap:6px;margin-top:8px}.cb-price label{flex:1;min-width:0}
 .cb-price input{width:100%;height:38px;padding:0 10px;border:1px solid #e3dff0;border-radius:9px;font-size:14px}
 .cb-icon-btn{display:grid;place-items:center;width:38px;height:38px;flex-shrink:0;border:0;border-radius:9px;background:#f2ebff;color:#5702e1;cursor:pointer}
 .cb-switch{display:flex;align-items:center;gap:10px;font-size:14px;color:#2a2833;cursor:pointer}
 .cb-toolbar{display:flex;align-items:center;gap:10px}
 .cb-search{flex:1;display:flex;align-items:center;gap:10px;height:46px;padding:0 14px;background:#fff;border:1px solid #e3dff0;border-radius:12px;color:#6a6875}
 .cb-search:focus-within{border-color:#5702e1;box-shadow:0 0 0 3px #5702e11f}
 .cb-search input{flex:1;min-width:0;border:0;outline:none;background:transparent;font-size:15px;color:#0b0a12}
 .cb-filter-btn{display:none;height:46px;border-radius:12px;background:#fff;border:1px solid #e3dff0;color:#0b0a12;font-size:14px;gap:8px}
 .cb-badge{display:grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#5702e1;color:#fff;font-size:11px}
 .cb-sort{display:flex;align-items:center;gap:8px;font-size:13px;color:#6a6875}
 .cb-sort select{height:46px;padding:0 12px;border:1px solid #e3dff0;border-radius:12px;background:#fff;font-size:14px;color:#0b0a12}
 .cb-summary{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin:14px 0}
 .cb-summary p{margin:0;font-size:14px;color:#6a6875}.cb-summary strong{color:#0b0a12}
 .cb-chips{display:flex;flex-wrap:wrap;gap:6px}
 .cb-chip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px 0 12px;border:1px solid #ddccff;border-radius:999px;background:#f2ebff;color:#4500b5;font-size:13px;font-weight:600;cursor:pointer}
 .cb-chip-clear{height:32px;padding:0 6px;border:0;background:none;font-size:13px;font-weight:700;color:#6a6875;text-decoration:underline;cursor:pointer}
 .cb-error{padding:12px 14px;border-radius:12px;background:#fff1f1;color:#a3172b;font-size:14px}.cb-error button{border:0;background:none;color:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
 .cb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;transition:opacity .15s}.cb-grid.is-loading{opacity:.55}
 .cb-card{position:relative;display:flex;flex-direction:column;min-width:0;text-align:left;padding:12px;background:#fff;border:1px solid #eae8f0;border-radius:14px;transition:border-color .15s,box-shadow .15s}
 .cb-card:hover{border-color:#c9a7ff;box-shadow:0 8px 22px #5702e112}
 .cb-photo{display:flex;align-items:center;justify-content:center;height:170px;margin-bottom:10px}
 .cb-photo img{display:block;width:100%;height:100%;object-fit:contain}
 .cb-fav{position:absolute;top:8px;right:8px}
 .cb-brand{font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:#8a8794}
 .cb-name{margin:2px 0 0;font-size:14px;line-height:1.4;font-weight:700;min-height:39px}
 .cb-name a{color:#0b0a12;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.cb-name a:hover{color:#5702e1}
 .cb-amount{display:flex;flex-direction:column;align-items:flex-start;margin-top:8px;line-height:1.2}.cb-amount small{font-size:12px;color:#6a6875}.cb-amount b{font-size:20px;font-weight:800;letter-spacing:-.4px;color:#0b0a12}
 .cb-stores{font-size:12px;color:#6a6875;min-height:17px}.cb-stores em{font-style:normal;color:#008f5d;font-weight:600}
 .is-muted{color:#6a6875!important;font-size:15px!important}
 .cb-actions{display:flex;gap:8px;margin-top:auto;padding-top:12px}
 .cb-buy{flex:1;height:40px;min-height:40px;border-radius:10px;background:#5702e1;color:#fff;font-size:13px;font-weight:700}.cb-buy:hover{background:#4500b5}
 .cb-compare{display:grid;place-items:center;width:40px;height:40px;flex-shrink:0;border:1px solid #e3dff0;border-radius:10px;background:#fff;color:#5702e1;cursor:pointer}
 .cb-compare:hover{background:#f2ebff}.cb-compare.is-selected{background:#5702e1;border-color:#5702e1;color:#fff}
 .cb-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:48px 16px;text-align:center;color:#6a6875;background:#fff;border:1px dashed #ddccff;border-radius:16px}.cb-empty h2{margin:0;font-size:18px;color:#0b0a12}.cb-empty p{margin:0}
 .cb-more-btn{display:flex;margin:22px auto 0;height:46px;padding:0 24px;border-radius:12px;background:#fff;border:1px solid #ddccff;color:#5702e1;font-size:14px;font-weight:700}
 .cb-pages{margin-top:18px}
 .cb-backdrop{display:none}
 .cb-editorial{margin-top:0}
 @media(max-width:960px){
  .cb-layout{grid-template-columns:minmax(0,1fr);gap:0}
  .cb-filter-btn{display:inline-flex}
  .cb-sort span{display:none}
  .cb-filters{position:fixed;z-index:60;left:0;right:0;bottom:0;top:auto;max-height:86dvh;padding:0;border-radius:20px 20px 0 0;transform:translateY(105%);transition:transform .22s ease;display:flex;flex-direction:column;box-shadow:0 -10px 40px #14082a30}
  .cb-filters.is-open{transform:none}
  .cb-sheet-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #f0eef5;font-size:16px}
  .cb-sheet-body{overflow-y:auto;padding:0 16px;flex:1}
  .cb-sheet-foot{display:flex;gap:10px;padding:12px 16px;border-top:1px solid #f0eef5}.cb-sheet-foot .btn{flex:1;height:46px;border-radius:12px}.cb-clear{background:#f2ebff;color:#5702e1}
  .cb-backdrop{display:block;position:fixed;inset:0;z-index:59;border:0;background:#0b0a1266}
 }
 @media(max-width:640px){
  .cb-toolbar{flex-wrap:wrap}.cb-search{flex-basis:100%}
  .cb-filter-btn,.cb-sort{flex:1}.cb-sort select{width:100%}
  .cb-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .cb-card{padding:10px}.cb-photo{height:130px}.cb-amount b{font-size:17px}.cb-name{font-size:13px}
  .cb-buy{font-size:12px}
 }
</style>
