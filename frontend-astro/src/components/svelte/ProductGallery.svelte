<script lang="ts">
 import {onMount} from 'svelte';
 import LibraryButton from './LibraryButton.svelte';
 import Icon from './Icon.svelte';
 export let productId:string;
 export let name:string;
 export let images:{url:string;alt:string}[]=[];
 let active=0;
 let dialog:HTMLDialogElement;
 let imageElement:HTMLImageElement;
 let loadedImages:string[]=[],failedImages:string[]=[];
 $: current=images[Math.min(active,Math.max(0,images.length-1))];
 $: imageLoading=Boolean(current&&!loadedImages.includes(current.url)&&!failedImages.includes(current.url));
 onMount(()=>{if(current&&imageElement?.complete){if(imageElement.naturalWidth)loadedImages=[current.url];else failedImages=[current.url];}});
 function move(direction:number){if(images.length)active=(active+direction+images.length)%images.length;}
</script>
<div class="market-gallery" class:has-thumbnails={images.length>0} data-product-gallery>
 {#if images.length}<div class="market-thumbnails" aria-label="Imagens do produto">{#each images as image,index}<button class:is-selected={active===index} aria-label={'Ver imagem '+(index+1)+' de '+name} aria-pressed={active===index} onclick={()=>active=index}><img src={image.url} alt="" width="72" height="80" loading={index?'lazy':'eager'} /></button>{/each}</div>{/if}
 <div class="market-photo-frame"><div class="market-photo-favorite"><LibraryButton ids={[productId]} compact /></div>
 {#if current&&!failedImages.includes(current.url)}<button class="market-photo-zoom" class:image-loading={imageLoading} aria-busy={imageLoading} disabled={imageLoading} aria-label={'Ampliar imagem de '+name} onclick={()=>dialog.showModal()}>
  {#if imageLoading}<span class="skeleton product-image-skeleton" role="status" aria-label="Carregando imagem do produto"><span class="sr-only">Carregando imagem do produto…</span></span>{/if}
  <img bind:this={imageElement} src={current.url} alt={current.alt||name} width="500" height="500" fetchpriority="high" onload={()=>loadedImages=[...loadedImages,current.url]} onerror={()=>failedImages=[...failedImages,current.url]} />
 </button>{:else}<div class="market-photo-empty"><Icon name="image" size={44} /><span>Imagem indisponível</span></div>{/if}
 {#if images.length>1}<button class="market-photo-arrow previous" aria-label="Imagem anterior" onclick={()=>move(-1)}>‹</button><button class="market-photo-arrow next" aria-label="Próxima imagem" onclick={()=>move(1)}>›</button>{/if}
 <p class="market-photo-caption"><Icon name="image" size={14} />Imagem ilustrativa. Pode variar conforme a loja.</p></div>
</div>
<dialog bind:this={dialog} class="modal product-image-modal" aria-label={'Imagem ampliada de '+name}><div class="modal-box"><button class="btn btn-circle btn-ghost image-modal-close" aria-label="Fechar imagem" onclick={()=>dialog.close()}>✕</button>{#if current}<img src={current.url} alt={current.alt||name} width="900" height="900" />{/if}</div><form method="dialog" class="modal-backdrop"><button>Fechar</button></form></dialog>

<style>
 .market-photo-zoom{position:relative}
 .market-photo-zoom.image-loading{opacity:1}
 .image-loading img{visibility:hidden}
 .product-image-skeleton{position:absolute;inset:32px 20px 16px;border-radius:12px}
 @media(max-width:900px){.product-image-skeleton{inset:30px 12px 8px}}
 @media(max-width:640px){.product-image-skeleton{inset:35px 12px 10px}}
 @media(prefers-reduced-motion:reduce){.skeleton{animation:none}}
</style>
