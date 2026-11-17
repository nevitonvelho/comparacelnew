<script lang="ts">
import type { HomeProduct } from '../../lib/catalog';
import Icon from './Icon.svelte';import HomeCard from './HomeCard.svelte';
import {selection,notice} from '../../lib/session-store';
import {money,siteLink} from '../../lib/catalog-ui';
export let featured:HomeProduct[];export let pool:HomeProduct[];export let pair:HomeProduct[];export let notebook:HomeProduct|undefined;export let headphones:HomeProduct|undefined;export let categories:any[];export let available=true;
let tab='featured',visibleCount=24;
$: candidates=tab==='offers'?pool.filter(p=>/oferta|desconto|promo/i.test(p.label||'')):tab==='price'?[...pool].sort((a,b)=>a.price!-b.price!):pool;
$: shown=candidates.slice(0,visibleCount);
// Store titles carry SEO filler ("Celular …, Ram, Câmera…"); the hero shows only the model.
const shortName=(name:string)=>name.replace(/^\s*['"]+/,'').replace(/^(celular|smartphone)\s+/i,'').split(/\s*,\s*|\s+[|–—]\s+/)[0].trim()||name;
$: gap=pair.length===2&&pair[0].price!==null&&pair[1].price!==null?Math.abs(pair[0].price-pair[1].price):0;
</script>  <main id="conteudo">
    <section class="home-hero" aria-labelledby="hero-title">
      <div class="container hh-inner">
        <div class="hh-copy">
          <p class="hh-eyebrow"><span aria-hidden="true"></span>Compare antes. Escolha melhor.</p>
          <h1 id="hero-title">Compare sua próxima compra. <em>Sem tanta dúvida.</em></h1>
          <p class="hh-description">Geladeiras, fogões, máquinas de lavar, TVs, celulares e muito mais. Coloque seus favoritos lado a lado e escolha com mais clareza.</p>
          <div class="hh-actions">
            <a class="btn hh-primary" href={siteLink('/catalogo')}>Explorar produtos<Icon name="arrow" size={18} /></a>
            <a class="btn hh-secondary" href={siteLink('/comparar')}>Fazer uma comparação</a>
          </div>
          <ul class="hh-trust" aria-label="Por que comparar">
            <li><span><Icon name="check" size={13} /></span>Preços em um só lugar</li>
            <li><span><Icon name="check" size={13} /></span>Compare as lojas</li>
            <li><span><Icon name="check" size={13} /></span>Especificações completas</li>
          </ul>
        </div>
        {#if pair.length === 2}<aside class="hh-card" aria-label="Uma comparação para começar">
          <p class="hh-card-label"><Icon name="compare" size={15} />Comparação em destaque</p>
          <div class="hh-pair">
            {#each pair as p, i}<a href={p.href} class="hh-product"><span class="hh-picture"><img src={p.imageUrl} alt={p.name} width="160" height="160" decoding="async" /></span><strong title={p.name}>{shortName(p.name)}</strong><b>{p.price===null?'Consultar preço':money(p.price)}</b><small>na {p.bestOffer.store}</small></a>{#if i===0}<span class="hh-vs" aria-hidden="true">VS</span>{/if}{/each}
          </div>
          {#if gap}<p class="hh-gap"><Icon name="tag" size={15} />Diferença de <strong>{money(gap)}</strong> entre os dois</p>{/if}
          <button class="btn hh-compare" data-compare-pair onclick={()=>{selection.set(pair.map(p=>p.id));notice.set('Produtos selecionados. Abra a comparação abaixo.');}}>Comparar lado a lado<Icon name="arrow" size={17} /></button>
        </aside>{/if}
      </div>
    </section>
    <div class="container home-content">
      <nav class="category-strip" aria-label="Explore por categoria">{#each categories as c}<a class="category-tile" href={siteLink(c.href)}><span class="category-cover" class:is-icon={!c.image}>{#if c.image}<img src={c.image} alt="" width="72" height="72" loading="lazy" decoding="async" />{:else}<Icon name={c.icon} size={26} />{/if}</span><span class="category-label">{c.label}</span></a>{/each}</nav>
      <section class="promotions" aria-label="Mais maneiras de escolher">
        <a href="#produtos" class="card promotion promotion-offers"><div><h2>Ofertas em<br />um só lugar</h2><p>Compare o preço de diversas<br />lojas e economize de verdade.</p><span class="round-arrow"><Icon name="arrow" size={16} /></span></div><div class="offer-pictures promotion-visual" aria-hidden="true">{#if featured[0]}<img src={featured[0].imageUrl} width="90" height="110" alt="" loading="lazy" />{/if}{#if headphones}<img src={headphones.imageUrl} width="100" height="110" alt="" loading="lazy" />{/if}<span class="discount-tag">%</span></div></a>
        <a href={siteLink('/comunidade')} class="card promotion promotion-compare" id="mais-comparados"><div><h2>Mais comparados<br />da semana</h2><p>Veja os produtos que os usuários<br />mais estão comparando.</p><span class="round-arrow"><Icon name="arrow" size={16} /></span></div><div class="compare-pictures promotion-visual" aria-hidden="true">{#each pair as p}<img src={p.imageUrl} width="70" height="85" alt="" loading="lazy" />{/each}{#if headphones}<img src={headphones.imageUrl} width="80" height="85" alt="" loading="lazy" />{/if}</div></a>
        <a href={siteLink('/blog')} class="card promotion promotion-guides"><div><h2>Guias de compra</h2><p>Dicas e comparativos para<br />te ajudar a escolher melhor.</p><span class="round-arrow"><Icon name="arrow" size={16} /></span></div>{#if notebook}<div class="promotion-visual" aria-hidden="true"><img class="guide-picture" src={notebook.imageUrl} width="180" height="120" alt="" loading="lazy" /></div>{/if}</a>
      </section>
      <section class="featured-section" id="produtos" aria-labelledby="featured-title">
        <div class="featured-heading"><div><h2 id="featured-title">Produtos em destaque</h2><p>Compare os melhores preços nas principais lojas</p></div>
          <div role="tablist" class="tabs featured-tabs" aria-label="Ordenar produtos"><button role="tab" class="tab" class:tab-active={tab==='featured'} aria-selected={tab==='featured'} aria-controls="featured-products" id="tab-featured" data-product-tab="featured" onclick={()=>{tab='featured';visibleCount=24;}}>Destaques</button><button role="tab" class="tab" class:tab-active={tab==='price'} aria-selected={tab==='price'} aria-controls="featured-products" id="tab-price" data-product-tab="price" onclick={()=>{tab='price';visibleCount=24;}}>Menores preços</button><button role="tab" class="tab" class:tab-active={tab==='offers'} aria-selected={tab==='offers'} aria-controls="featured-products" id="tab-offers" data-product-tab="offers" onclick={()=>{tab='offers';visibleCount=24;}}>Em oferta</button></div>
          <a class="all-products" href={siteLink('/catalogo')}>Ver todos<Icon name="arrow" size={16} /></a>
        </div>
        {#if !available}<div role="alert" class="catalog-error">Não foi possível carregar os produtos agora. <a href="/">Tentar novamente</a></div>{/if}
        <div class="product-grid" id="featured-products" role="tabpanel" aria-labelledby={'tab-'+tab}>{#each shown as p,i}<HomeCard product={p} index={i} products={pool} />{/each}</div>
        {#if shown.length}<div class="home-more-products"><p role="status">{shown.length} de {candidates.length} produtos nesta seleção</p>{#if shown.length<candidates.length}<button class="btn btn-primary" onclick={()=>visibleCount+=24}>Mostrar mais produtos <Icon name="chevron" size={16}/></button>{:else}<a class="btn btn-outline" href={siteLink('/catalogo')}>Explorar todo o catálogo <Icon name="arrow" size={16}/></a>{/if}</div>{/if}
        <p class="empty-offers" data-empty-offers hidden={shown.length>0}>Nenhuma oferta foi marcada neste recorte. <a href={siteLink('/catalogo')}>Explore todos os produtos.</a></p>
      </section>
      <p class="affiliate-disclosure">Podemos receber comissão pelos links de oferta, sem custo extra para você. Preços e disponibilidade podem mudar; confirme as condições na loja.</p>
    </div>
  </main>

<style>
 .home-hero{position:relative;overflow:hidden;isolation:isolate;background:radial-gradient(60% 90% at 80% 45%,#ecdfff 0,#f6f0ff 38%,transparent 70%),linear-gradient(180deg,#fdfcff,#faf7ff)}
 .home-hero::before{content:'';position:absolute;inset:0;z-index:-1;background-image:radial-gradient(#5702e11f 1px,transparent 1px);background-size:22px 22px;mask-image:radial-gradient(50% 70% at 80% 50%,#000,transparent);-webkit-mask-image:radial-gradient(50% 70% at 80% 50%,#000,transparent)}
 .hh-inner{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,500px);gap:64px;align-items:center;padding-block:56px 64px}
 .hh-eyebrow{display:inline-flex;align-items:center;gap:8px;margin:0 0 20px;padding:6px 12px;border-radius:999px;background:#f0e7ff;color:#4a03bd;font-size:12px;font-weight:700;line-height:1}
 .hh-eyebrow span{width:7px;height:7px;border-radius:50%;background:#5702e1;box-shadow:0 0 0 3px #5702e126}
 .hh-copy h1{margin:0;max-width:620px;font-size:clamp(38px,4.1vw,60px);line-height:1.04;font-weight:800;letter-spacing:-.03em;word-spacing:.04em;color:#0b0a12;text-wrap:balance}
 .hh-copy h1 em{display:block;font-style:normal;color:#5702e1}
 .hh-description{margin:20px 0 28px;max-width:540px;font-size:17px;line-height:1.6;color:#57536e}
 .hh-actions{display:flex;flex-wrap:wrap;gap:12px}
 .hh-actions .btn{height:50px;padding:0 22px;border-radius:12px;font-size:15px;font-weight:650;gap:8px}
 .hh-primary{background:#5702e1;color:#fff;box-shadow:0 10px 24px -10px #5702e1b3}.hh-primary:hover{background:#4500b5}
 .hh-secondary{background:#fff;color:#1f1a2e;border:1px solid #e3dcef}.hh-secondary:hover{border-color:#5702e1;color:#5702e1}
 .hh-trust{display:flex;flex-wrap:wrap;gap:10px 22px;margin:28px 0 0;padding:0;list-style:none;font-size:13px;color:#4c4863}
 .hh-trust li{display:flex;align-items:center;gap:8px}
 .hh-trust span{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#e9fbef;color:#0f8a3c}
 .hh-card{background:#fff;border:1px solid #ece6f7;border-radius:24px;padding:22px;box-shadow:0 30px 60px -28px #3f02a259,0 2px 6px #1a0b3a0a}
 .hh-card-label{display:flex;align-items:center;gap:7px;margin:0 0 16px;font-size:12px;font-weight:700;color:#5702e1}
 .hh-pair{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:14px}
 .hh-product{display:flex;flex-direction:column;min-width:0;color:#1f1a2e;text-decoration:none}
 .hh-picture{display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:180px;padding:16px;border-radius:16px;background:#f7f4fc;margin-bottom:12px;transition:background .2s}
 .hh-product:hover .hh-picture{background:#f0e7ff}
 .hh-picture img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;mix-blend-mode:multiply}
 .hh-product strong{font-size:14px;line-height:1.35;font-weight:650;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.7em}
 .hh-product b{margin-top:8px;font-size:20px;font-weight:800;color:#0f8a3c;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
 .hh-product small{font-size:12px;color:#7a7590}
 .hh-vs{position:absolute;left:50%;top:90px;transform:translate(-50%,-50%);display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:#0b0a12;color:#fff;font-size:12px;font-weight:800;border:4px solid #fff;box-shadow:0 6px 16px #0b0a1229}
 .hh-gap{display:flex;align-items:center;gap:7px;margin:16px 0 0;padding:10px 12px;border-radius:12px;background:#f2fbf5;color:#24603a;font-size:13px}
 .hh-gap strong{color:#0f7a35}
 .hh-compare{width:100%;height:50px;margin-top:14px;border-radius:12px;background:#5702e1;color:#fff;font-size:15px;font-weight:650;gap:8px}.hh-compare:hover{background:#4500b5}
 @media(max-width:1100px){.hh-inner{grid-template-columns:minmax(0,1fr) minmax(0,420px);gap:40px}.hh-picture{height:150px}.hh-vs{top:75px}}
 @media(max-width:860px){.hh-inner{grid-template-columns:1fr;gap:32px;padding-block:36px 44px}.hh-card{max-width:520px}}
 @media(max-width:640px){.hh-inner{padding-block:24px 32px}.hh-copy h1{font-size:clamp(32px,9vw,42px)}.hh-description{font-size:15px;margin:16px 0 22px}.hh-actions .btn{flex:1 1 auto;height:48px;font-size:14px;padding:0 16px}.hh-trust{gap:8px 16px;font-size:12px}.hh-card{padding:16px;border-radius:20px}.hh-picture{height:120px;padding:10px}.hh-vs{top:60px;width:36px;height:36px;font-size:11px}.hh-product strong{font-size:13px}.hh-product b{font-size:17px}}
 .home-more-products{display:flex;flex-direction:column;align-items:center;gap:12px;margin-top:26px}.home-more-products p{font-size:12px;color:#85809a;margin:0}.home-more-products .btn{font-size:12px;padding:12px 22px;border-radius:9px;min-height:42px}
</style>
