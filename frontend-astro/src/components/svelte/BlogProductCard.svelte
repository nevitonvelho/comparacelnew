<script lang="ts">
 import {money,publicProductSlug,type Product} from '../../../../lib/product-model';
 import {purchaseOffers,offerCta} from '../../../../lib/product-offers';
 import {storeLogo} from '../../lib/catalog-ui';
 /** `compact` is the grid tile of the guide summary; the default is the card placed inside each section. */
 export let product:Product;export let compact=false;export let position='blog_article';
 $: offers=purchaseOffers(product);
 $: best=offers[0];
 $: href='/produto/'+publicProductSlug(product.id);
 $: price=best?.price??product.price;
 $: logo=best?storeLogo(best.store):null;
</script>
{#if compact}
<a class="blog-tile" {href}>
 <span class="blog-tile-photo">{#if product.imageUrl}<img src={product.imageUrl} alt="" width="160" height="140" loading="lazy" decoding="async" />{/if}</span>
 <span class="blog-tile-brand">{product.brand}</span>
 <strong class="blog-tile-name">{product.name}</strong>
 <span class="blog-tile-price">{#if price!=null}<small>{offers.length>1?'A partir de':'Melhor preço'}</small><b>{money(price)}</b>{:else}<b class="is-muted">Consultar preço</b>{/if}</span>
 <span class="blog-tile-meta">{offers.length>1?`em ${offers.length} lojas`:best?best.store:'Veja a ficha'}</span>
 <span class="blog-tile-cta">Ver ofertas →</span>
</a>
{:else}
<article class="blog-product" data-analytics-view={best?'offer_view':undefined} data-product-id={product.id} data-offer-id={best?.id} data-product-name={product.name} data-merchant={best?.store} data-button-position={position}>
 <a class="blog-product-photo" {href} aria-label={'Ver '+product.name}>{#if product.imageUrl}<img src={product.imageUrl} alt={product.name} width="220" height="200" loading="lazy" decoding="async" />{/if}</a>
 <div class="blog-product-info">
  <span class="blog-product-brand">{product.brand}</span>
  <a class="blog-product-name" {href}>{product.name}</a>
  {#if price!=null}
   <div class="blog-product-price"><b>{money(price)}</b>{#if best?.priceCondition==='pix'}<span class="blog-product-pix">no Pix</span>{/if}</div>
   <div class="blog-product-store">{#if logo}<img src={logo} alt="" width="56" height="20" loading="lazy" />{/if}<span>{offers.length>1?`Menor preço entre ${offers.length} lojas`:best?`Oferta na ${best.store}`:'Preço de referência'}{#if best?.priceUpdatedAt} · atualizado em {new Date(best.priceUpdatedAt).toLocaleDateString('pt-BR')}{/if}</span></div>
  {:else}
   <div class="blog-product-price"><b class="is-muted">Consultar preço</b></div>
  {/if}
  <div class="blog-product-actions">
   {#if best?.url}<a class="btn btn-primary blog-product-buy" href={best.url} target="_blank" rel="sponsored noopener noreferrer" data-affiliate-link data-product-id={product.id} data-product-name={product.name} data-offer-id={best.id} data-merchant={best.store} data-button-position={position}>{offerCta(best.store)} ↗</a>{/if}
   <a class="btn blog-product-compare" {href}>{offers.length>1?'Comparar preços':'Ver ficha completa'}</a>
  </div>
 </div>
</article>
{/if}
