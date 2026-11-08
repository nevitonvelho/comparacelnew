<script lang="ts">
 import {publicProductSlug,money,type Product} from '../../../../lib/product-model';
 import {purchaseOffers} from '../../../../lib/product-offers';
 import {choose} from '../../lib/session-store';
 import LibraryButton from './LibraryButton.svelte';
 export let product:Product;export let products:Product[]=[];
 $: offers=purchaseOffers(product);$: offer=offers[0];
</script>
<article class="product-card card" data-product-id={product.id}>
 <div class="product-picture"><a href={'/produto/'+publicProductSlug(product.id)} aria-label={'Ver '+product.name}>{#if product.imageUrl}<img src={product.imageUrl} alt={product.imageAlt||product.name} loading="lazy" width="220" height="180" />{:else}<span>Imagem indisponível</span>{/if}</a><div class="card-favorite"><LibraryButton ids={[product.id]} compact /></div></div>
 <div class="product-info"><h3><a href={'/produto/'+publicProductSlug(product.id)}>{product.name}</a></h3><p class="muted">{product.specCount??product.specs.length} especificações</p>{#if offer}<p class="product-price">{money(offer.price!)}</p><p class="muted">{offer.store}</p><a class="btn offer-button" data-affiliate-link data-analytics-view="offer_view" data-product-id={product.id} data-product-name={product.name} data-offer-id={offer.id} data-merchant={offer.store} data-button-position="product_card" href={offer.url!} target="_blank" rel="sponsored noopener noreferrer">Ver oferta ↗</a>{:else}<p>Sem ofertas disponíveis</p>{/if}<button class="compare-card" onclick={()=>choose(product,products)}>+ Comparar</button></div>
</article>
