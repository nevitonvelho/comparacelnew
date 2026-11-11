<script lang="ts">
 import {money} from '../../../../lib/product-model';
 export let item:any;export let rank=1;
</script>
<article class="pair-card"><span class="pair-rank" class:gold={rank===1} class:silver={rank===2} class:bronze={rank===3}>{rank}</span><a class="pair-products" href={'/comparar/'+item.id} aria-label={'Comparar '+item.products.map((p:any)=>p.name).join(' e ')}>{#each item.products as product,index}{#if index===1}<span class="pair-vs">VS</span>{/if}<div>{#if product.imageUrl}<img src={product.imageUrl} alt={product.name} width="160" height="135" loading="lazy"/>{/if}<h3 title={product.name}>{product.name}</h3><p>{product.price==null?'Consultar ofertas':money(product.price)}</p></div>{/each}</a><a class="pair-open" href={'/comparar/'+item.id}>Ver comparação →</a><small>{Number(item.views||0).toLocaleString('pt-BR')} visitas</small></article>
<style>
 .pair-card{position:relative;display:flex;flex-direction:column;min-width:0;border:1px solid #f1edf8;border-radius:12px;background:#fff;padding:18px 11px 12px;box-shadow:0 4px 18px #4d2a8503}
 .pair-rank{position:absolute;left:10px;top:10px;width:20px;height:20px;display:grid;place-items:center;font-size:10px;font-weight:750;color:#fff;background:#c7a5ff;border-radius:50%;z-index:1}
 .pair-rank.gold{background:#ffca4e}.pair-rank.silver{background:#b0b5c3}.pair-rank.bronze{background:#ffa05d}
 .pair-products{display:grid;grid-template-columns:minmax(0,1fr) 34px minmax(0,1fr);align-items:start;gap:4px;margin-bottom:14px}
 .pair-products>div{min-width:0;text-align:center;display:grid;grid-template-rows:112px 34px 20px;gap:8px}
 .pair-products img{height:112px;width:100%;object-fit:contain;margin:0;grid-row:1}
 .pair-products h3{grid-row:2;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;font-size:11px;line-height:17px;height:34px;margin:0;font-weight:750;overflow-wrap:anywhere}
 .pair-products p{grid-row:3;font-size:10px;line-height:20px;white-space:nowrap;margin:0;color:#76809b}
 .pair-vs{align-self:start;margin-top:39px;display:grid;place-items:center;width:34px;height:34px;border:1px solid #e8daff;border-radius:50%;color:#5e02f0;background:#f3ebff;font-size:12px;line-height:1;font-weight:850}
 .pair-open{display:block;text-align:center;background:#5d02ef;color:#fff;border-radius:7px;padding:10px 5px;font-size:11px;margin-top:auto;font-weight:650}
 .pair-open:hover{background:#4a02bf}.pair-card>small{display:block;font-size:9px;line-height:15px;color:#9297b0;text-align:center;margin-top:7px}
 @media(max-width:560px){.pair-products>div{grid-template-rows:90px 32px 18px;gap:7px}.pair-products img{height:90px}.pair-card{padding:18px 8px 10px}.pair-products{gap:3px;grid-template-columns:minmax(0,1fr) 27px minmax(0,1fr)}.pair-vs{width:27px;height:27px;margin-top:31px;font-size:10px}.pair-products h3{font-size:10px;line-height:16px;height:32px}.pair-products p{font-size:9px;line-height:18px}.pair-open{font-size:10px}}
</style>
