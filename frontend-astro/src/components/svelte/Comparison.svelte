<script lang="ts">
 import ComparisonDetail from './ComparisonDetail.svelte';
 import {onMount} from 'svelte';
 import {categoryNames,comparisonRows,comparisonSection,comparisonSlug,publicProductSlug,money,specHasValue,type Product} from '../../../../lib/product-model';
 import {comparisonFacts} from '../../../../lib/comparison-quality';
 import {purchaseOffers,lowestOfferPrice} from '../../../../lib/product-offers';
 import {selection,initSession,notice} from '../../lib/session-store';
 import LibraryButton from './LibraryButton.svelte';import Offers from './Offers.svelte';import Engagement from './Engagement.svelte';import Editorial from './Editorial.svelte';
 import ComparisonBuilder from './ComparisonBuilder.svelte';
 export let data:any;
 let onlyDifferent=false,shareStatus='',shareUrl='';
 $: pair=data.initialPair as Product[]|undefined;
 $: a=pair?.[0];$: b=pair?.[1];
 $: rows=a&&b?comparisonRows(a,b).map(row=>({...row,section:comparisonSection(row)})):[];
 $: groups=[...new Set(rows.map(r=>r.section))];$: facts=a&&b?comparisonFacts(a,b):null;
 onMount(()=>{initSession();});
 async function share(){shareUrl=location.origin+'/comparar/'+comparisonSlug([a!.id,b!.id]);try{await navigator.clipboard.writeText(shareUrl);shareStatus='Link copiado!';}catch{shareStatus='Copie o link abaixo para compartilhar.';}}
</script>
<main id="conteudo" class="container migrated-page comparison-page" data-page-type="comparison">
 <nav class="breadcrumbs text-sm" aria-label="Caminho da página"><ul><li><a href="/">Início</a></li><li><a href="/comunidade">Comparações de produtos</a></li></ul></nav>{#if !pair}<header class="page-heading"><span class="badge badge-primary badge-outline">ESCOLHA COM MAIS CLAREZA</span><h1>{pair&&a&&b?`${a.name} vs ${b.name}`:'Comparar produtos lado a lado'}</h1><p>Compare preços, especificações cadastradas e diferenças verificáveis.</p></header>{/if}
 {#if !pair}<ComparisonBuilder />
 {:else if a?.identityReviewRequired||b?.identityReviewRequired}<div class="alert alert-info">Identificação dos produtos em revisão. As especificações e ofertas estão suspensas até a conferência.</div><a class="btn btn-primary" href="/comparar">Escolher outros produtos</a>
 {:else if a&&b}<ComparisonDetail {a} {b} {data}/>{/if}
</main>
<style>
 .comparison-page{padding-top:16px;padding-bottom:48px}
 .comparison-page:has(:global(.comparison-detail)){min-height:70vh}
 .comparison-page:has(:global(.comparison-detail))>.breadcrumbs{font-size:10px;color:#848ba5;margin-bottom:10px}
 :global(body:has(.comparison-detail)){background:#fbf8ff}
</style>
