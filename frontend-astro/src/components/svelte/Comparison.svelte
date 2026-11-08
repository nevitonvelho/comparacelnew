<script lang="ts">
 import ComparisonDetail from './ComparisonDetail.svelte';
 import {onMount} from 'svelte';
 import {categoryNames,comparisonRows,comparisonSection,comparisonSlug,publicProductSlug,money,specHasValue,type Product} from '../../../../lib/product-model';
 import {comparisonFacts} from '../../../../lib/comparison-quality';
 import {purchaseOffers,lowestOfferPrice} from '../../../../lib/product-offers';
 import {selection,initSession,notice} from '../../lib/session-store';
 import LibraryButton from './LibraryButton.svelte';import Offers from './Offers.svelte';import Engagement from './Engagement.svelte';import Editorial from './Editorial.svelte';
 import LoadingSkeleton from './LoadingSkeleton.svelte';
 export let data:any;export let products:Product[]=[];
 let catalog=products,category=data.initialPair?.[0]?.category||products[0]?.category||'celulares',first=data.initialPair?.[0]?.id||'',second=data.initialPair?.[1]?.id||'',queryA='',queryB='',onlyDifferent=false,shareStatus='',shareUrl='',loading=false,error='';
 $: pair=data.initialPair as Product[]|undefined;
 $: a=pair?.[0]||catalog.find(p=>p.id===first);$: b=pair?.[1]||catalog.find(p=>p.id===second);
 $: choices=catalog.filter(p=>p.category===category&&!p.identityReviewRequired);
 $: rows=a&&b?comparisonRows(a,b).map(row=>({...row,section:comparisonSection(row)})):[];
 $: groups=[...new Set(rows.map(r=>r.section))];$: facts=a&&b?comparisonFacts(a,b):null;
 $: valid=Boolean(a&&b&&a.id!==b.id&&a.category===b.category);
 onMount(()=>{initSession();if(!pair){const selected=$selection;first=selected[0]||first;second=selected[1]||second;if(first)category=catalog.find(p=>p.id===first)?.category||category;void loadCatalog();}});
 async function loadCatalog(){loading=true;try{const response=await fetch('/api/catalog');if(!response.ok)throw Error();catalog=await response.json();}catch{error='Não foi possível carregar os produtos. Tente novamente.';}finally{loading=false;}}
 function changeCategory(){first='';second='';selection.set([]);}
 function update(index:number,id:string){if(index===0)first=id;else second=id;selection.set([first,second].filter(Boolean));}
 async function share(){shareUrl=location.origin+'/comparar/'+comparisonSlug([a!.id,b!.id]);try{await navigator.clipboard.writeText(shareUrl);shareStatus='Link copiado!';}catch{shareStatus='Copie o link abaixo para compartilhar.';}}
</script>
<main id="conteudo" class="container migrated-page comparison-page" data-page-type="comparison">
 <nav class="breadcrumbs text-sm" aria-label="Caminho da página"><ul><li><a href="/">Início</a></li><li><a href="/comunidade">Comparações de produtos</a></li></ul></nav>{#if !pair}<header class="page-heading"><span class="badge badge-primary badge-outline">ESCOLHA COM MAIS CLAREZA</span><h1>{pair&&a&&b?`${a.name} vs ${b.name}`:'Comparar produtos lado a lado'}</h1><p>Compare preços, especificações cadastradas e diferenças verificáveis.</p></header>{/if}
 {#if !pair}<section class="card comparison-builder"><div class="section-heading"><div><h2>Monte sua comparação</h2><p>Escolha dois produtos da mesma categoria.</p></div><label>Categoria dos produtos<select class="select" aria-label="Categoria dos produtos" bind:value={category} onchange={changeCategory}>{#each [...new Set(catalog.map(p=>p.category))] as id}<option value={id}>{categoryNames[id]||id}</option>{/each}</select></label></div><div class="comparison-selectors">{#each [0,1] as index}{@const selected=index===0?a:b}<div class="card bg-base-200"><label for={'comparison-query-'+index}>Buscar produto {index+1}</label><input id={'comparison-query-'+index} class="input" type="search" value={index===0?queryA:queryB} oninput={event=>{if(index===0)queryA=event.currentTarget.value;else queryB=event.currentTarget.value;}} placeholder="Digite o nome ou modelo" /><label for={'comparison-select-'+index}>Produto {index+1}</label><select id={'comparison-select-'+index} class="select" aria-label={'Produto '+(index+1)} value={index===0?first:second} onchange={event=>update(index,event.currentTarget.value)}><option value="">Selecione um produto</option>{#each choices.filter(p=>p.id!==(index===0?second:first)&&p.name.toLocaleLowerCase('pt-BR').includes((index===0?queryA:queryB).toLocaleLowerCase('pt-BR'))) as product}<option value={product.id}>{product.name}</option>{/each}</select>{#if selected?.imageUrl}<img src={selected.imageUrl} alt={selected.name} width="180" height="150" />{/if}</div>{/each}</div><div class="builder-actions"><div class="builder-status">{#if loading}<LoadingSkeleton variant="inline" label="Carregando catálogo…" />{:else}<p role="status">{error||`${[first,second].filter(Boolean).length} de 2 produtos selecionados`}</p>{/if}</div><button class="btn btn-ghost" onclick={()=>{first='';second='';selection.set([]);}}>Limpar seleção</button><a class="btn btn-secondary" aria-disabled={!valid} href={valid?'/comparar/'+comparisonSlug([first,second]):undefined}>Comparar produtos →</a></div></section>
 {:else if a?.identityReviewRequired||b?.identityReviewRequired}<div class="alert alert-info">Identificação dos produtos em revisão. As especificações e ofertas estão suspensas até a conferência.</div><a class="btn btn-primary" href="/comparar">Escolher outros produtos</a>
 {:else if a&&b}<ComparisonDetail {a} {b} {data}/>{/if}
</main>
<style>
 .comparison-page{padding-top:16px;padding-bottom:48px}
 .comparison-page:has(:global(.comparison-detail)){min-height:70vh}
 .comparison-page:has(:global(.comparison-detail))>.breadcrumbs{font-size:10px;color:#848ba5;margin-bottom:10px}
 :global(body:has(.comparison-detail)){background:#f8f9ff}
</style>
