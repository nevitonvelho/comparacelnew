<script lang="ts">
 import {onMount} from 'svelte';
 import {categoryNames,type Product} from '../../../../lib/product-model';
 import {purchaseOffers} from '../../../../lib/product-offers';
 import {catalogSummary} from '../../../../lib/catalog-summary';
 import CatalogBrowser from './CatalogBrowser.svelte';
 import {session,library,libraryReady,notice,initSession,login,logout,comparisonPath,type LibraryKind} from '../../lib/session-store';
 import ProductCard from './ProductCard.svelte';
 import LibraryButton from './LibraryButton.svelte';
 import LoadingSkeleton from './LoadingSkeleton.svelte';
 export let view:string;export let data:any={};export let products:Product[]=[];export let settings:any;
 export let search='';export let pagination:any[]=[];export let editorial:any;
 let catalog=products,query=data.defaultSearch||'',category=data.defaultCategory||'todas',brand=data.defaultBrand||'',store=data.defaultStore||'',sort='name',limit=data.initialPage?24:24;
 let message='',busy=false,catalogLoading=false,complete=view==='catalog';
 let tab:LibraryKind=new URLSearchParams(search).get('aba')==='favoritos'?'likedProducts':'savedComparisons';
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 $: categories=settings?.categories||Object.entries(categoryNames).map(([id,name])=>({id,name}));
 $: brands=[...new Set(catalog.map(p=>p.brand))].sort();
 $: stores=[...new Set(catalog.flatMap(p=>purchaseOffers(p).map(o=>o.store)))].sort();
 $: filtered=catalog.filter(p=>(category==='todas'||p.category===category)&&(!brand||p.brand===brand)&&(!store||purchaseOffers(p).some(o=>o.store===store))&&normalize(p.name+' '+p.brand).includes(normalize(query.trim()))).sort((a,b)=>sort==='price'?(a.price??Infinity)-(b.price??Infinity):sort==='price-desc'?(b.price??0)-(a.price??0):a.name.localeCompare(b.name,'pt-BR'));
 $: shown=filtered.slice(0,limit);
 $: initialTotal=data.initialPage&&!query&&!store&&!brand?data.initialPage.total:filtered.length;
 $: if(view==='account'&&$session.user&&!complete&&!catalogLoading)void completeCatalog();
 onMount(initSession);
 async function completeCatalog(){catalogLoading=true;try{const response=await fetch('/api/catalog',{cache:'no-store'});if(!response.ok)throw Error('Não foi possível carregar o catálogo.');catalog=(await response.json()).map(catalogSummary);complete=true;}catch(error){message=String(error);complete=true;}finally{catalogLoading=false;}}
 async function enter(){busy=true;try{await login();}catch{message='Não foi possível entrar. Permita a janela de login e tente novamente.';}finally{busy=false;}}
 async function exit(){try{await logout();}catch{message='Não foi possível sair da conta.';}}
 function resolve(id:string){return catalog.find(p=>p.id===id||p.aliases?.includes(id));}

</script>
<main id="conteudo" class="container migrated-page" data-page-type={view==='catalog'&&query.trim()?'search':undefined}>
{#if message}<p class="page-alert" role="alert">{message}</p>{/if}
{#if view==='catalog'}
 <CatalogBrowser {data} {settings} {pagination} {editorial} />
{:else if view==='account'}
 {#if $session.loading}<LoadingSkeleton variant="account" count={4} label="Carregando sua conta…" />
 {:else if !$session.user}<section class="account-welcome"><span class="eyebrow">SUAS ESCOLHAS EM UM SÓ LUGAR</span><h1>Guarde seus favoritos.<br />Volte quando quiser.</h1><p>Entre com Google para salvar comparações e marcar os produtos de que você gosta.</p><button class="btn explore-button" disabled={busy} onclick={enter}>{busy?'Entrando…':'Entrar com Google'}</button></section>
 {:else}<header class="page-heading account-heading"><div><span class="eyebrow">MINHA CONTA</span><h1>Olá, {$session.user.displayName?.split(' ')[0]||'bem-vindo'}.</h1><p>Suas comparações e seus favoritos ficam guardados na sua conta.</p></div><button class="btn" onclick={exit}>Sair da conta</button></header>
 <div class="account-tabs tabs tabs-box" aria-label="Itens da minha conta">{#each [['savedComparisons','Comparações salvas'],['likedProducts','Produtos favoritos'],['likedComparisons','Comparações favoritas']] as [kind,label]}<button class="tab" class:tab-active={tab===kind} class:active={tab===kind} onclick={()=>tab=kind as LibraryKind}>{label} <span>{$library[kind as LibraryKind].length}</span></button>{/each}</div>
 {#if $session.error}<p role="alert">{$session.error}</p>{:else if !$libraryReady||catalogLoading}<LoadingSkeleton count={4} label="Carregando seus itens…" />{:else if !$library[tab].length}<section class="empty-state"><h2>{tab==='savedComparisons'?'Suas próximas comparações começam aqui.':'Encontre seus favoritos.'}</h2><p>Explore o catálogo para escolher os seus produtos.</p><a class="btn explore-button" href="/catalogo">Explorar produtos →</a></section>
 {:else if tab==='likedProducts'}<div class="product-grid">{#each $library[tab] as item}{@const product=resolve(item.productIds[0])}{#if product}<ProductCard {product} products={catalog} />{:else}<article><p>Este produto não está mais disponível.</p><LibraryButton kind={tab} ids={item.productIds} /></article>{/if}{/each}</div>
 {:else}<div class="saved-grid">{#each $library[tab] as item}<article class="saved-comparison"><div class="comparison-items">{#each item.productIds as id}{@const product=resolve(id)}<div>{#if product?.imageUrl}<img src={product.imageUrl} alt={product.name} width="160" height="150" />{/if}<h3>{product?.name||'Produto indisponível'}</h3></div>{/each}</div><a class="btn explore-button" href={comparisonPath(item.productIds)}>Abrir comparação →</a><LibraryButton kind={tab} ids={item.productIds} /></article>{/each}</div>{/if}{/if}
{:else if view==='brands'}
 <header class="page-heading"><h1>Explore por marca.</h1></header><div class="brand-grid">{#each data.brands||[] as brand}<a href={'/marca/'+brand.slug}>{brand.name} →</a>{/each}</div>
{/if}
</main>
