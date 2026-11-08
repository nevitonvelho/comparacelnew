<script lang="ts">
 import {money,type Product,type Offer} from '../../../../lib/product-model';
 import {purchaseOffers} from '../../../../lib/product-offers';
 import {storeLogo} from '../../lib/catalog-ui';
 export let product:Product;export let position='product_offers';export let offers:Offer[]|null=null;
 $: rows=offers??purchaseOffers(product);
</script>
<p class="affiliate-disclosure">Podemos receber comissão pelas compras nos links das lojas, sem custo extra para você. Confira versão, frete, disponibilidade e condições no anúncio.</p>
<div class="offer-list">{#each rows as offer}<article class="card offer-row" data-analytics-view="offer_view" data-product-id={product.id} data-offer-id={offer.id} data-product-name={product.name} data-merchant={offer.store} data-button-position={position}><div class="offer-store">{#if storeLogo(offer.store)}<img src={storeLogo(offer.store)!} alt="" width="90" height="32" loading="lazy" />{/if}<strong>{offer.store}</strong><small>{offer.variantName||product.name}</small>{#if offer.priceUpdatedAt}<small>Atualizado em {new Date(offer.priceUpdatedAt).toLocaleDateString('pt-BR')}</small>{/if}</div><div><strong class="offer-price">{offer.price===null?'Consultar na loja':money(offer.price)}</strong>{#if offer.priceCondition==='pix'}<span class="badge badge-success badge-soft">No Pix</span>{/if}</div><a class="btn btn-primary" href={offer.url!} target="_blank" rel="sponsored noopener noreferrer" data-affiliate-link data-product-id={product.id} data-product-name={product.name} data-offer-id={offer.id} data-merchant={offer.store} data-button-position={position}>Ir à loja ↗</a></article>{/each}{#if !rows.length}<p class="empty-state">Sem ofertas disponíveis no momento.</p>{/if}</div>
