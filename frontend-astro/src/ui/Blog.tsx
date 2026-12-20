import { useState, type ReactNode } from 'react';
import Button from 'antd/es/button';
import Input from 'antd/es/input';
import Tag from 'antd/es/tag';
import Ui from './Ui';
import Icon from './Icon';
import { Crumbs, OfferButton, StoreMark } from './parts';
import { day, money } from './format';
import { blogArchiveHref, paginateBlogPosts } from '../../../lib/blog-pagination';
import { comparisonSlug, publicProductSlug, type Product } from '../../../lib/product-model';
import { offerCta, purchaseOffers } from '../../../lib/product-offers';

type Post = { slug: string; title: string; description: string; category: string; coverUrl?: string; coverAlt?: string; author?: string; publishAt: string };
const ArticleCard = ({ post, large = false }: { post: Post; large?: boolean }) => <article className={'post' + (large ? ' is-large' : '')}><a className="post-cover" href={'/blog/' + post.slug} tabIndex={-1} aria-hidden="true">{post.coverUrl ? <img src={post.coverUrl} alt={post.coverAlt || post.title} width="640" height="380" loading={large ? 'eager' : 'lazy'} decoding="async" /> : <Icon name="bag" size={36} />}</a><div><p className="post-meta">{post.category} · <time dateTime={post.publishAt}>{day(post.publishAt, { day: '2-digit', month: 'short', year: 'numeric' })}</time></p><h3><a href={'/blog/' + post.slug}>{post.title}</a></h3><p>{post.description}</p></div></article>;

export function BlogIndex({ posts, page, category }: { posts: Post[]; page?: string; category?: string }) {
  const [query, setQuery] = useState('');
  const listing = paginateBlogPosts(posts, page, category), categories = [...new Set(posts.map(post => post.category))], text = query.trim().toLocaleLowerCase('pt-BR');
  const found = text ? posts.filter(post => `${post.title} ${post.description}`.toLocaleLowerCase('pt-BR').includes(text)) : listing.posts;
  return <Ui><main id="conteudo" className="wrap page"><Crumbs items={[{ label: 'Início', href: '/' }, ...(category ? [{ label: 'Guias de compra', href: '/blog' }, { label: category }] : [{ label: 'Guias de compra' }])]} /><header className="page-head"><h1>{category ? `Guias: ${category}` : 'Guias de compra'}</h1><p>O que conferir antes de escolher, explicado sem enrolação.</p></header>
    <div className="toolbar"><Input className="t-search" type="search" allowClear prefix={<Icon name="search" size={18} />} placeholder="Buscar nos guias" aria-label="Buscar artigos" maxLength={120} value={query} onChange={e => setQuery(e.target.value)} /></div>
    <nav className="chips" aria-label="Filtrar artigos por categoria"><a href="/blog" aria-current={category ? undefined : 'page'}>Todos</a>{categories.map(item => <a key={item} href={blogArchiveHref(1, item)} aria-current={category === item ? 'page' : undefined}>{item}</a>)}<a href="/stories">Web Stories</a></nav>
    {listing.featured && !text && <ArticleCard post={listing.featured as Post} large />}
    <section id="artigos" className="posts" aria-label="Artigos">{found.map(post => <ArticleCard key={post.slug} post={post} />)}</section>{!found.length && (text || !listing.featured) && <div className="empty"><h2>{text ? 'Nenhum artigo encontrado' : 'Os primeiros artigos estão a caminho'}</h2></div>}
    {!text && listing.totalPages > 1 && <nav className="pages" aria-label="Paginação dos artigos">{listing.page > 1 && <a href={blogArchiveHref(listing.page - 1, category)} rel="prev">Anterior</a>}<span>Página {listing.page} de {listing.totalPages}</span>{listing.page < listing.totalPages && <a href={blogArchiveHref(listing.page + 1, category)} rel="next">Próxima</a>}</nav>}
    <p className="disclosure"><a href="/blog/sobre">Como produzimos os guias e quais são os critérios editoriais</a></p></main></Ui>;
}
export function Share() {
  const [status, setStatus] = useState('');
  return <Ui><Button onClick={async () => { try { await navigator.clipboard.writeText(location.href); setStatus('Link copiado!'); } catch { setStatus('Copie o endereço desta página.'); } }}><Icon name="external" size={16} />Compartilhar</Button><span role="status" className="share-status">{status}</span></Ui>;
}
function GuideProduct({ product }: { product: Product }) {
  const offers = purchaseOffers(product), best = offers[0], href = '/produto/' + publicProductSlug(product.id), price = best?.price ?? product.price;
  return <article className="guide-product" data-analytics-view={best ? 'offer_view' : undefined} data-product-id={product.id} data-offer-id={best?.id} data-product-name={product.name} data-merchant={best?.store} data-button-position="blog_article"><a href={href} tabIndex={-1} aria-hidden="true">{product.imageUrl && <img src={product.imageUrl} alt="" width="180" height="160" loading="lazy" decoding="async" />}</a><div><p className="p-brand">{product.brand}</p><a className="g-name" href={href}>{product.name}</a>{price != null && <p className="g-price"><strong>{money(price)}</strong>{best && <span><StoreMark store={best.store} height={18} />{best.store}{best.priceCondition === 'pix' && ', no Pix'}</span>}</p>}<div className="actions">{best && <OfferButton product={product} offer={best} position="blog_article" view={false} text={offerCta(best.store)} />}<Button href={href}>{offers.length > 1 ? 'Comparar preços' : 'Ver ficha'}</Button></div></div></article>;
}
export function ArticlePage({ data, share }: { data: any; share?: ReactNode }) {
  const post = data.post, products: Product[] = data.products || [], related = (data.allPosts || []).filter((p: Post) => p.slug !== post.slug).slice(0, 4);
  return <Ui><main id="conteudo" className="wrap page article"><Crumbs items={[{ label: 'Início', href: '/' }, { label: 'Guias de compra', href: '/blog' }, { label: post.category, href: blogArchiveHref(1, post.category) }]} />
    <header className="page-head"><h1>{post.title}</h1><p>{post.description}</p><p className="post-meta">{post.author}, <time dateTime={post.publishAt}>{day(post.publishAt)}</time>{post.updatedAt?.slice(0, 10) !== post.publishAt?.slice(0, 10) && <>, atualizado em <time dateTime={post.updatedAt}>{day(post.updatedAt)}</time></>}</p>{share}</header>
    {post.coverUrl && <img className="cover" src={post.coverUrl} alt={post.coverAlt || post.title} width="1100" height="620" fetchPriority="high" />}
    <div className="article-in"><aside><nav className="toc" aria-label="Neste guia"><h2>Neste guia</h2><ol>{post.sections.map((section: any, i: number) => <li key={i}><a href={'#secao-' + (i + 1)}>{section.heading}</a></li>)}</ol></nav></aside>
      <article className="prose"><div dangerouslySetInnerHTML={{ __html: data.renderedIntroduction || '' }} />
        {products.length > 0 && <section><h2>Produtos deste guia</h2><p className="disclosure">Seleção do catálogo, sem testes práticos. Podemos receber comissão pelos links das lojas, sem custo extra para você.</p><div className="tiles">{products.map(p => { const best = purchaseOffers(p)[0]; return <a key={p.id} href={'/produto/' + publicProductSlug(p.id)}>{p.imageUrl && <img src={p.imageUrl} alt="" width="140" height="120" loading="lazy" decoding="async" />}<strong>{p.name}</strong><b>{best?.price != null ? money(best.price) : 'Ver ficha'}</b></a>; })}</div>{products.length === 2 && products[0].category === products[1].category && <Button type="primary" href={'/comparar/' + comparisonSlug(products.map(p => p.id))}>Comparar os dois</Button>}</section>}
        {(data.renderedSections || []).map((section: any, i: number) => { const product = section.productId && products.find(p => p.id === section.productId); return <section key={i} id={'secao-' + (i + 1)}><h2>{section.heading}</h2>{product && <GuideProduct product={product} />}<div dangerouslySetInnerHTML={{ __html: section.renderedBody }} /></section>; })}
        {post.sources?.length > 0 && <section><h2>Fontes consultadas</h2><ul>{post.sources.map((source: any) => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a></li>)}</ul></section>}
        <section className="author"><h2>{post.author}</h2><p>{post.authorBio}</p><a href="/blog/sobre">Conheça nossos critérios editoriais</a></section></article></div>
    {related.length > 0 && <section className="block"><h2>Leia também</h2><div className="posts">{related.map((p: Post) => <ArticleCard key={p.slug} post={p} />)}</div></section>}</main></Ui>;
}
export function StoriesPage({ stories, children }: { stories: any[]; children?: ReactNode }) {
  return <Ui><main id="conteudo" className="wrap page"><Crumbs items={[{ label: 'Início', href: '/' }, { label: 'Guias de compra', href: '/blog' }, { label: 'Web Stories' }]} /><header className="page-head"><h1>Dicas para a sua próxima compra</h1><p>Guias visuais rápidos sobre o que conferir antes de escolher.</p></header><div className="stories">{stories.map(story => <a key={story.slug} href={'/stories/' + story.slug}><img src={story.posterUrl} alt="" width="360" height="480" loading="lazy" /><span><Tag>{story.slides.length} telas</Tag><strong>{story.title}</strong></span></a>)}</div>{!stories.length && <div className="empty"><p>Os primeiros stories estão sendo preparados. Enquanto isso, <a href="/blog">explore nossos guias de compra</a>.</p></div>}{children}</main></Ui>;
}
