<script lang="ts">
import type { HomeProduct } from '../../lib/catalog';
import Icon from './Icon.svelte';import HomeCard from './HomeCard.svelte';
import {selection,notice} from '../../lib/session-store';
import {money,siteLink} from '../../lib/catalog-ui';
export let featured:HomeProduct[];export let pool:HomeProduct[];export let pair:HomeProduct[];export let notebook:HomeProduct|undefined;export let headphones:HomeProduct|undefined;export let categories:any[];export let available=true;
let tab='featured',visibleCount=24;
$: candidates=tab==='offers'?pool.filter(p=>/oferta|desconto|promo/i.test(p.label||'')):tab==='price'?[...pool].sort((a,b)=>a.price!-b.price!):pool;
$: shown=candidates.slice(0,visibleCount);
</script>  <main id="conteudo">
    <section class="hero-section" aria-labelledby="hero-title">
      <div class="hero-background" aria-hidden="true"></div>
      <div class="container hero-inner">
        <div class="hero-copy">
          <p class="eyebrow"><span class="eyebrow-dots" aria-hidden="true"><i></i><i></i><i></i></span>COMPARE ANTES. ESCOLHA MELHOR.</p>
          <h1 id="hero-title">Compare sua<br class="desktop-break" /> próxima compra.<br /><em>Sem tanta dúvida.</em></h1>
          <p class="hero-description">Celulares, notebooks, TVs, eletrodomésticos e muito mais.<br class="wide-break" /> Coloque seus favoritos lado a lado e escolha com mais clareza.</p>
          <div class="hero-actions">
            <a class="btn explore-button" href={siteLink('/catalogo')}>Explorar produtos<Icon name="arrow" size={18} /></a>
            <a class="btn comparison-button" href={siteLink('/comparar')}>Fazer uma comparação<Icon name="arrow" size={18} /></a>
          </div>
          <ul class="trust-points" aria-label="Por que comparar">
            <li><Icon name="tag" size={16} />Preços em um só lugar</li>
            <li><Icon name="shield" size={16} />Compare as lojas</li>
            <li><Icon name="chart" size={16} />Especificações completas</li>
          </ul>
        </div>
        <div class="hero-mascot">
          <img src="/images/mascot-shopping.webp" alt="Mascote do Comparacel sorrindo, segurando um celular e fazendo sinal de positivo" width="900" height="900" fetchpriority="high" />
        </div>
        <div class="mascot-speech" aria-hidden="true">Compare preços<br /> e encontre a<br /><strong>melhor oferta!</strong><span>↳</span></div>
        {#if pair.length === 2}<aside class="card hero-comparison" aria-label="Uma comparação para começar">
          <div class="comparison-items">{#each pair as p}<a href={p.href} class="mini-product"><img src={p.imageUrl} alt={p.name} width="125" height="135" decoding="async" /><Icon name="heart" size={17} class="mini-heart" /><strong title={p.name}>{p.name}</strong><b>{p.price===null?'Consultar preço':money(p.price)}</b><span>{p.bestOffer.store}</span></a>{/each}</div>
          <button class="btn hero-compare-button" data-compare-pair onclick={()=>{selection.set(pair.map(p=>p.id));notice.set('Produtos selecionados. Abra a comparação abaixo.');}}>Comparar produtos<Icon name="arrow" size={17} /></button>
        </aside>{/if}
      </div>
    </section>
    <div class="container home-content">
      <nav class="category-strip" aria-label="Explore por categoria">{#each categories as c}<a class="category-tile" class:is-highlighted={c.active} href={siteLink(c.href)}><Icon name={c.icon} size={28} /><span>{c.label}</span></a>{/each}</nav>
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
 .home-more-products{display:flex;flex-direction:column;align-items:center;gap:12px;margin-top:26px}.home-more-products p{font-size:12px;color:#85809a;margin:0}.home-more-products .btn{font-size:12px;padding:12px 22px;border-radius:9px;min-height:42px}
</style>
