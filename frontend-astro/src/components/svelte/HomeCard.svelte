<script lang="ts">
import type { HomeProduct } from '../../lib/catalog';import Icon from './Icon.svelte';import LibraryButton from './LibraryButton.svelte';import {choose,selection} from '../../lib/session-store';import {money,storeLogo} from '../../lib/catalog-ui';export let product:HomeProduct;export let index:number;export let products:HomeProduct[]=[];$: p=product;$: logo=storeLogo(p.bestOffer.store);$: promotion=/oferta|desconto|promo/i.test(p.label||'');</script>
<article class="card product-card" data-product-card data-product-id={p.id} data-price={p.price} data-order={index} data-promotion={promotion ? 'true' : 'false'}>
  <div class="product-picture">
    <a href={p.href} aria-label={`Ver ${p.name}`}><img src={p.imageUrl} alt={p.imageAlt || p.name} width="210" height="160" loading="lazy" decoding="async" /></a>
    <div class="favorite-button"><LibraryButton ids={[p.id]} compact /></div>
    <button type="button" class="btn compare-product" data-select-product={p.id} onclick={()=>choose(p,products)} aria-label={`Adicionar ${p.name} à comparação`} aria-pressed={$selection.includes(p.id)}><Icon name="compare" size={14} />Comparar</button>
  </div>
  <div class="card-body product-info">
    <h3><a href={p.href} title={p.name}>{p.name}</a></h3>
    <p class="product-detail"><Icon name="shield" size={13} /><span>{p.specCount || p.specs.length ? `${p.specCount ?? p.specs.length} especificações` : 'Confira a ficha técnica'}</span></p>
    <p class="product-price">{p.price===null?'Consultar preço':money(p.price)}</p>
    <div class="product-store-row">
      <span class="store-name">{#if logo}<img src={logo} alt="" width="18" height="18" loading="lazy" />{:else}<Icon name="bag" size={15} />{/if}<span>{p.bestOffer.store}</span></span>
      <a class="btn offer-button" data-affiliate-link data-analytics-view="offer_view" data-product-id={p.id} data-product-name={p.name} data-offer-id={p.bestOffer.id} data-merchant={p.bestOffer.store} data-button-position="product_card" href={p.bestOffer.url} target="_blank" rel="sponsored noopener noreferrer" aria-label={`Ver oferta de ${p.name} em ${p.bestOffer.store}`}>Ver oferta<Icon name="external" size={13} /></a>
    </div>
  </div>
</article>
