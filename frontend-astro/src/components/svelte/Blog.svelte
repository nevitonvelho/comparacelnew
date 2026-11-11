<script lang="ts">
 import BlogArchive from './BlogArchive.svelte';
 import {paginateBlogPosts,blogArchiveHref} from '../../../../lib/blog-pagination';
 import {publicProductSlug,comparisonSlug,money} from '../../../../lib/product-model';
 import BlogProductCard from './BlogProductCard.svelte';
 export let view:string;export let data:any;
 let shareStatus='';
 $: listing=paginateBlogPosts(data.allPosts||[],data.search?.pagina,data.search?.categoria);
 $: post=data.post; $: products=data.products||[];
 const date=(value:string)=>new Date(value).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
 async function share(){try{await navigator.clipboard.writeText(location.href);shareStatus='Link copiado!';}catch{shareStatus='Copie o endereço desta página para compartilhar.';}}
</script>
{#if view==='blog'}<BlogArchive {data}/>{:else}
<main id="conteudo" class="container migrated-page blog-page">
 <nav class="tabs tabs-border blog-navigation" aria-label="Navegação do blog"><a class="tab" href="/blog">Guias de compra</a><a class="tab" href="/stories">Web Stories</a><a class="tab" href="/blog/sobre">Sobre o blog e critérios editoriais</a></nav>
 {#if post}<nav class="breadcrumbs text-sm"><ul><li><a href="/blog">Blog</a></li><li>{post.category}</li></ul></nav><header class="page-heading article-header"><span class="badge badge-primary badge-outline">{post.category}</span><h1>{post.title}</h1><p>{post.description}</p><small>{post.author} · Publicado em <time datetime={post.publishAt}>{date(post.publishAt)}</time>{#if post.updatedAt?.slice(0,10)!==post.publishAt?.slice(0,10)} · Atualizado em {date(post.updatedAt)}{/if}</small><div><button class="btn btn-sm btn-outline" onclick={share}>Compartilhar ↗</button><span role="status">{shareStatus}</span></div>{#if post.coverUrl}<img class="article-cover" src={post.coverUrl} alt={post.coverAlt||post.title} width="1100" height="650" fetchpriority="high" />{/if}</header>
 <div class="article-layout"><article class="editorial-copy article-body">{@html data.renderedIntroduction||''}{#if products.length}<section class="blog-products-summary"><h2>Compare os produtos deste guia</h2><p class="blog-products-note">Seleção do catálogo, sem testes práticos. Podemos receber comissão pelos links das lojas, sem custo extra para você.</p><div class="blog-tiles">{#each products as product}<BlogProductCard {product} compact />{/each}</div></section>{/if}
 {#each data.renderedSections||[] as section,index}<section id={'secao-'+(index+1)}><h2>{section.heading}</h2>{#if section.productId}{@const product=products.find((p:any)=>p.id===section.productId)}{#if product}<BlogProductCard {product} />{/if}{/if}{@html section.renderedBody}</section>{/each}
 {#if post.sources?.length}<section><h2>Fontes consultadas</h2><ul>{#each post.sources as source}<li><a href={source.url} target="_blank" rel="noopener noreferrer">{source.label} ↗</a></li>{/each}</ul></section>{/if}<section class="card bg-base-200 author-box"><span class="eyebrow">RESPONSABILIDADE EDITORIAL</span><h2>{post.author}</h2><p>{post.authorBio}</p><a href="/blog/sobre">Conheça nossos critérios editoriais →</a></section></article>
 <aside class="article-aside"><nav class="menu bg-base-200 rounded-box" aria-label="Neste guia"><h2>Neste guia</h2>{#each post.sections as section,index}<a href={'#secao-'+(index+1)}>{section.heading}</a>{/each}</nav><section class="page-section"><h2>Confira no comparador</h2>{#each products as product}<a class="linked-product aside-product" href={'/produto/'+publicProductSlug(product.id)}>{#if product.imageUrl}<img src={product.imageUrl} alt="" width="48" height="48" loading="lazy" />{/if}<span><strong>{product.name}</strong>{#if product.price!=null}<small>{money(product.price)}</small>{/if}</span></a>{/each}{#if products.length===2&&products[0].category===products[1].category}<a class="btn btn-primary" href={'/comparar/'+comparisonSlug(products.map((p:any)=>p.id))}>Comparar os dois</a>{/if}</section><section><h2>Leia também</h2>{#each (data.allPosts||[]).filter((p:any)=>p.slug!==post.slug).slice(0,4) as item}<a class="linked-product" href={'/blog/'+item.slug}>{item.title} →</a>{/each}</section></aside></div>{/if}
 <aside class="card compare-banner bg-primary text-primary-content"><div><h2>Sua escolha, com mais informação.</h2><p>Confira as diferenças que importam para você.</p></div><a class="btn btn-secondary" href="/comparar">Abrir comparador →</a></aside>
</main>

{/if}
