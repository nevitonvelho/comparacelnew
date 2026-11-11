<script lang="ts">
 import {onMount} from 'svelte';
 import {categoryNames,comparisonSlug,money} from '../../../../lib/product-model';
 import {selection,initSession} from '../../lib/session-store';
 import Icon from './Icon.svelte';
 type Item={id:string;slug:string;name:string;brand:string;category:string;imageUrl:string;price:number|null;stores:number};
 type Popular={id:string;category:string;products:{id:string;name:string;imageUrl:string;price:number|null}[]};
 let slots:(Item|null)[]=[null,null],queries=['',''],results:Item[][]=[[],[]],searching=[false,false],open=[false,false],popular:Popular[]=[],error='';
 const timers:ReturnType<typeof setTimeout>[]=[];const controllers:(AbortController|null)[]=[null,null];
 $: category=slots[0]?.category||slots[1]?.category||'';
 const label=(id:string)=>categoryNames[id]||(id.charAt(0).toUpperCase()+id.slice(1)).replace(/-/g,' ');
 $: valid=Boolean(slots[0]&&slots[1]&&slots[0].id!==slots[1].id&&slots[0].category===slots[1].category);
 $: href=valid?'/comparar/'+comparisonSlug([slots[0]!.id,slots[1]!.id]):undefined;
 onMount(()=>{
  initSession();
  const ids=$selection.filter(Boolean).slice(0,2);
  if(ids.length)fetch('/api/catalog/search?ids='+encodeURIComponent(ids.join(','))).then(r=>r.ok?r.json():null).then(data=>{if(data?.products)slots=[data.products[0]||null,data.products[1]||null];}).catch(()=>{});
  // Text typed before hydration has no input event; search it once the page is interactive.
  document.querySelectorAll<HTMLInputElement>('.cmp-input input').forEach((input,index)=>{if(input.value.trim())search(index,input.value);});
  fetch('/api/popular-comparisons?category=todas&period=7d').then(r=>r.ok?r.json():null).then(data=>{popular=(data?.comparisons||[]).slice(0,4);}).catch(()=>{});
 });
 function search(index:number,value:string){
  queries[index]=value;open[index]=true;clearTimeout(timers[index]);controllers[index]?.abort();
  if(value.trim().length<2){results[index]=[];searching[index]=false;return;}
  searching[index]=true;
  timers[index]=setTimeout(async()=>{
   const controller=new AbortController();controllers[index]=controller;
   const other=slots[1-index];
   const params=new URLSearchParams({q:value.trim(),limit:'8'});
   if(other){params.set('category',other.category);params.set('exclude',other.id);}
   try{const response=await fetch('/api/catalog/search?'+params,{signal:controller.signal});if(!response.ok)throw Error();results[index]=(await response.json()).products||[];error='';}
   catch(e){if((e as Error).name!=='AbortError'){results[index]=[];error='Não foi possível buscar agora. Tente novamente.';}}
   finally{if(controllers[index]===controller)searching[index]=false;}
  },220);
 }
 function pick(index:number,item:Item){slots[index]=item;queries[index]='';results[index]=[];open[index]=false;sync();}
 function clear(index:number){slots[index]=null;sync();}
 function reset(){slots=[null,null];queries=['',''];results=[[],[]];sync();}
 function sync(){selection.set(slots.filter(Boolean).map(item=>item!.id));}
 function keys(index:number,event:KeyboardEvent){if(event.key==='Enter'&&results[index][0]){event.preventDefault();pick(index,results[index][0]);}if(event.key==='Escape')open[index]=false;}
</script>
<section class="cmp-builder" aria-label="Monte sua comparação">
 <div class="cmp-slots">
  {#each [0,1] as index}
   {@const item=slots[index]}
   <div class="cmp-slot" class:is-filled={item}>
    <span class="cmp-slot-label">Produto {index+1}</span>
    {#if item}
     <div class="cmp-picked">
      <a class="cmp-picked-photo" href={'/produto/'+item.slug} aria-label={'Ver '+item.name}>{#if item.imageUrl}<img src={item.imageUrl} alt="" width="180" height="160" />{/if}</a>
      <span class="cmp-picked-brand">{item.brand}</span>
      <strong class="cmp-picked-name">{item.name}</strong>
      <span class="cmp-picked-price">{item.price==null?'Consultar preço':money(item.price)}{#if item.stores>1}<small> · {item.stores} lojas</small>{/if}</span>
      <button class="btn cmp-change" type="button" onclick={()=>clear(index)}><Icon name="compare" size={15} />Trocar produto</button>
     </div>
    {:else}
     <div class="cmp-search">
      <div class="cmp-input">
       <Icon name="search" size={18} />
       <input type="search" placeholder={slots[1-index]?`Buscar outro em ${label(category).toLowerCase()}`:'Digite o nome, marca ou modelo'} aria-label={'Buscar produto '+(index+1)} autocomplete="off" value={queries[index]} oninput={event=>search(index,event.currentTarget.value)} onkeydown={event=>keys(index,event)} onfocus={()=>open[index]=true} />
      </div>
      {#if slots[1-index]}<p class="cmp-hint">Mostrando só {label(category).toLowerCase()}, para a comparação fazer sentido.</p>{/if}
      {#if open[index]&&queries[index].trim().length>=2}
       <div class="cmp-results" role="listbox" aria-label={'Resultados para o produto '+(index+1)}>
        {#if searching[index]&&!results[index].length}<p class="cmp-empty">Buscando…</p>
        {:else if !results[index].length}<p class="cmp-empty">Nenhum produto encontrado. Tente outro nome ou modelo.</p>
        {:else}{#each results[index] as result}
         <button type="button" role="option" aria-selected="false" class="cmp-result" onclick={()=>pick(index,result)}>
          <span class="cmp-result-photo">{#if result.imageUrl}<img src={result.imageUrl} alt="" width="48" height="48" />{/if}</span>
          <span class="cmp-result-text"><strong>{result.name}</strong><small>{result.brand}{result.category?' · '+label(result.category):''}</small></span>
          <span class="cmp-result-price">{result.price==null?'—':money(result.price)}</span>
         </button>
        {/each}{/if}
       </div>
      {:else}
       <div class="cmp-placeholder"><Icon name="compare" size={26} /><span>{index===0?'Comece pelo produto que você já está de olho':'Agora escolha com o que comparar'}</span></div>
      {/if}
     </div>
    {/if}
   </div>
   {#if index===0}<span class="cmp-vs" aria-hidden="true">VS</span>{/if}
  {/each}
 </div>
 <div class="cmp-actions">
  <p class="cmp-status" role="status">{error||(valid?'Tudo pronto para comparar.':`${slots.filter(Boolean).length} de 2 produtos escolhidos`)}</p>
  {#if slots[0]||slots[1]}<button class="btn btn-ghost cmp-reset" type="button" onclick={reset}>Limpar</button>{/if}
  <a class="btn btn-primary cmp-go" class:is-disabled={!valid} aria-disabled={!valid} {href}>Comparar agora <Icon name="arrow" size={17} /></a>
 </div>
</section>
{#if popular.length}
 <section class="cmp-popular" aria-label="Comparações populares">
  <h2>Ou comece por uma comparação popular</h2>
  <div class="cmp-popular-grid">
   {#each popular as item}
    <a class="cmp-popular-card" href={'/comparar/'+item.id}>
     <span class="cmp-popular-photos">{#each item.products as product,i}{#if i===1}<b>vs</b>{/if}<span>{#if product.imageUrl}<img src={product.imageUrl} alt="" width="64" height="64" loading="lazy" />{/if}</span>{/each}</span>
     <span class="cmp-popular-names">{item.products.map(product=>product.name).join(' × ')}</span>
     <small>{label(item.category)}</small>
    </a>
   {/each}
  </div>
 </section>
{/if}
<style>
 :global(body:has(.cmp-builder) .selection-dock){display:none}
 .cmp-builder{margin-top:8px;padding:24px;background:#fff;border:1px solid #eae8f0;border-radius:20px;box-shadow:0 6px 30px #14082a0a}
 .cmp-slots{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:18px;align-items:stretch}
 .cmp-slot{position:relative;display:flex;flex-direction:column;gap:10px;min-width:0;min-height:330px;padding:18px;border:1.5px dashed #ddccff;border-radius:16px;background:#fcfaff}
 .cmp-slot.is-filled{border-style:solid;border-color:#eae8f0;background:#fff}
 .cmp-slot-label{font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#5702e1}
 .cmp-vs{align-self:center;display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:#0b0a12;color:#fff;font-size:13px;font-weight:800;letter-spacing:.5px}
 .cmp-search{display:flex;flex-direction:column;gap:10px;flex:1;min-width:0}
 .cmp-input{display:flex;align-items:center;gap:10px;height:50px;padding:0 14px;background:#fff;border:1px solid #e3dff0;border-radius:12px;color:#6a6875}
 .cmp-input:focus-within{border-color:#5702e1;box-shadow:0 0 0 3px #5702e11f}
 .cmp-input input{flex:1;min-width:0;border:0;outline:none;background:transparent;font-size:15px;color:#0b0a12}
 .cmp-hint{margin:0;font-size:12px;line-height:1.5;color:#6a6875}
 .cmp-results{display:flex;flex-direction:column;max-height:300px;overflow-y:auto;background:#fff;border:1px solid #eae8f0;border-radius:12px;padding:4px}
 .cmp-result{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:8px;border:0;border-radius:10px;background:transparent;text-align:left}
 .cmp-result:hover,.cmp-result:focus-visible{background:#f2ebff;outline:none}
 .cmp-result-photo{display:grid;place-items:center;width:48px;height:48px;background:#fff;border:1px solid #f0eef5;border-radius:8px;overflow:hidden}
 .cmp-result-photo img{display:block;width:100%;height:100%;object-fit:contain}
 .cmp-result-text{display:flex;flex-direction:column;min-width:0}
 .cmp-result-text strong{font-size:13px;line-height:1.35;font-weight:600;color:#0b0a12;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .cmp-result-text small{font-size:11px;color:#8a8794}
 .cmp-result-price{font-size:13px;font-weight:800;color:#0b0a12;white-space:nowrap}
 .cmp-empty{margin:0;padding:14px;font-size:13px;color:#6a6875}
 .cmp-placeholder{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px;text-align:center;color:#a39fb0;font-size:13px}
 .cmp-placeholder :global(svg){color:#c9a7ff}
 .cmp-picked{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}
 .cmp-picked-photo{display:flex;align-items:center;justify-content:center;height:170px;margin-bottom:10px}
 .cmp-picked-photo img{display:block;width:100%;height:100%;object-fit:contain}
 .cmp-picked-brand{font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:#8a8794}
 .cmp-picked-name{font-size:15px;line-height:1.4;color:#0b0a12;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .cmp-picked-price{font-size:20px;font-weight:800;letter-spacing:-.4px;color:#0b0a12}
 .cmp-picked-price small{font-size:12px;font-weight:600;color:#6a6875;letter-spacing:0}
 .cmp-change{margin-top:auto;align-self:flex-start;height:38px;min-height:38px;border-radius:10px;background:#f2ebff;color:#5702e1;font-size:12px;gap:6px}
 .cmp-change:hover{background:#e8dbff}
 .cmp-actions{display:flex;align-items:center;gap:12px;margin-top:20px;padding-top:18px;border-top:1px solid #f0eef5}
 .cmp-status{margin:0 auto 0 0;font-size:14px;color:#6a6875}
 .cmp-reset{height:46px;font-size:13px;color:#2a2833}
 .cmp-go{height:50px;padding-inline:26px;border-radius:12px;font-size:15px;font-weight:700;color:#fff}
 .cmp-go.is-disabled{background:#d9ccf5;color:#fff;pointer-events:none}
 .cmp-popular{margin-top:36px}
 .cmp-popular h2{font-size:20px;margin:0 0 14px}
 .cmp-popular-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
 .cmp-popular-card{display:flex;flex-direction:column;gap:6px;padding:14px;background:#fff;border:1px solid #eae8f0;border-radius:14px;color:#0b0a12;text-decoration:none;transition:border-color .15s}
 .cmp-popular-card:hover{border-color:#c9a7ff}
 .cmp-popular-photos{display:flex;align-items:center;justify-content:center;gap:10px;height:72px}
 .cmp-popular-photos>span{display:block;width:72px;height:72px;overflow:hidden}
 .cmp-popular-photos img{display:block;width:72px;height:72px;object-fit:contain}
 .cmp-popular-photos b{font-size:11px;font-weight:800;color:#5702e1}
 .cmp-popular-names{font-size:12px;line-height:1.4;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
 .cmp-popular-card small{font-size:11px;color:#8a8794}
 @media(max-width:760px){
  .cmp-builder{padding:14px;border-radius:16px}
  .cmp-slots{grid-template-columns:minmax(0,1fr);gap:10px}
  .cmp-slot{min-height:0;padding:14px}
  .cmp-vs{justify-self:center;width:38px;height:38px;font-size:11px;margin:-4px 0}
  .cmp-placeholder{padding:12px;flex-direction:row;justify-content:flex-start;text-align:left}
  .cmp-picked{display:grid;grid-template-columns:96px minmax(0,1fr);column-gap:14px;row-gap:2px;align-items:center}
  .cmp-picked-photo{grid-row:1 / span 4;height:96px;margin:0}
  .cmp-change{grid-column:2;margin-top:6px}
  .cmp-picked-price{font-size:17px}
  .cmp-actions{flex-wrap:wrap;margin-top:14px;padding-top:14px}
  .cmp-result{grid-template-columns:44px minmax(0,1fr);gap:10px}
  .cmp-result-photo{width:44px;height:44px}
  .cmp-result-price{grid-column:2;font-size:13px}
  .cmp-results{max-height:340px}
  .cmp-status{flex-basis:100%;font-size:13px}
  .cmp-go{flex:1}
 }
</style>
