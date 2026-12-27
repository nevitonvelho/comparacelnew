import { useState } from 'react';
import Button from 'antd/es/button';
import Segmented from 'antd/es/segmented';
import Ui from './Ui';
import Icon from './Icon';
import { atStore, CompareButton, Disclosure, LibraryButton, OfferButton, ProductCard, StoreMark } from './parts';
import { money } from './format';
import { WhatsApp } from './Group';
import { offers as groupOffers, photo, saved, sentOn } from '../lib/group-offers';
import type { ListingCard } from '../../../lib/catalog-listing';

export type HeroProduct = { id: string; href: string; name: string; imageUrl: string | null; price: number | null; store: string };
export type Gap = { card: ListingCard; offers: { id: string; store: string; price: number }[]; saving: number };
type Category = { label: string; href: string; icon: string; image?: string | null; count: number };

export function Hero({ pair, pairHref, total }: { pair: HeroProduct[]; pairHref: string; total: number }) {
  const gap = pair.length === 2 && pair[0].price != null && pair[1].price != null ? Math.abs(pair[0].price - pair[1].price) : 0;
  return <Ui><section className="hero" aria-labelledby="hero-title"><div className="wrap hero-in">
    <div className="hero-copy"><h1 id="hero-title">Compare sua próxima compra. <em>Sem tanta dúvida.</em></h1>
      <p>Comparador de celulares, tablets, notebooks, TVs, geladeiras e muito mais. Veja o preço na Amazon, no Mercado Livre e na Shopee com a ficha técnica ao lado.</p>
      <div className="hero-cta"><Button size="large" className="lime" href="/catalogo">Explorar produtos<Icon name="arrow" size={18} /></Button><Button size="large" ghost href="/comparar">Comparar dois produtos</Button></div>
      {total > 0 && <p className="hero-note"><Icon name="check" size={16} />{total.toLocaleString('pt-BR')} produtos com oferta para comparar</p>}</div>
    {pair.length === 2 && <aside className="duel" aria-label="Uma comparação para começar">
      {/* The brand symbol at work: two cards, and the saving where they meet. */}
      <div className="duel-pair">{pair.map(p => <a key={p.id} href={p.href}><span className="duel-photo">{p.imageUrl && <img src={p.imageUrl} alt="" width="260" height="170" decoding="async" fetchPriority="high" />}</span><strong>{p.name}</strong><b>{p.price == null ? 'Consultar' : money(p.price)}</b><small>{atStore(p.store)}</small></a>)}<span className="duel-gap">{gap ? <><b>{'R$\u00a0' + Math.round(gap).toLocaleString('pt-BR')}</b>de diferença</> : <b>ou</b>}</span></div>
      <Button className="lime" size="large" block href={pairHref}>Comparar lado a lado<Icon name="arrow" size={18} /></Button>
    </aside>}
  </div></section></Ui>;
}

export function Categories({ categories }: { categories: Category[] }) {
  return <nav className="cats wrap" aria-label="Explore por categoria">{categories.map(c => <a key={c.href} href={c.href}><span className="cat-photo">{c.image ? <img src={c.image} alt="" width="96" height="96" loading="lazy" decoding="async" /> : <Icon name={c.icon} size={34} />}</span><strong>{c.label}</strong>{c.count > 0 && <small>{c.count} {c.count === 1 ? 'produto' : 'produtos'}</small>}</a>)}</nav>;
}

/** Same product, two or more stores: the reason to compare, shown with real catalog prices. */
export function Gaps({ gaps }: { gaps: Gap[] }) {
  if (!gaps.length) return null;
  const cards = gaps.map(gap => gap.card);
  return <Ui><section className="wrap block" aria-labelledby="gaps-title"><header className="sec-head"><div><h2 id="gaps-title">Mesmo produto, preços diferentes</h2><p>Quanto muda de uma loja para outra, pelos últimos preços registrados. Confirme no anúncio.</p></div></header>
    <div className="gaps">{gaps.map(({ card, offers, saving }) => <article key={card.id} className="gap" data-product-id={card.id}>
      <a className="gap-photo" href={'/produto/' + card.slug} tabIndex={-1} aria-hidden="true">{card.imageUrl && <img src={card.imageUrl} alt={card.imageAlt || card.name} width="150" height="150" loading="lazy" decoding="async" />}</a>
      <div className="gap-body"><h3><a href={'/produto/' + card.slug} title={card.name}>{card.shortName}</a></h3><p className="gap-save">Diferença de <strong>{money(saving)}</strong></p>
        <ul>{offers.map((offer, i) => <li key={offer.id} className={i === 0 ? 'is-best' : undefined}><StoreMark store={offer.store} height={18} /><span>{offer.store}</span><b>{money(offer.price)}</b></li>)}</ul>
        <div className="gap-actions"><OfferButton product={card} offer={offers[0]} position="home_price_gap" /><LibraryButton ids={[card.id]} compact /><CompareButton product={card} products={cards} /></div></div>
    </article>)}</div></section></Ui>;
}

export function Featured({ featured, cheapest, available }: { featured: ListingCard[]; cheapest: ListingCard[]; available: boolean }) {
  const [tab, setTab] = useState('featured'), [count, setCount] = useState(12);
  const pool = tab === 'price' ? cheapest : featured, all = [...featured, ...cheapest];
  return <Ui><section className="wrap block" id="produtos" aria-labelledby="featured-title"><header className="sec-head"><div><h2 id="featured-title">Produtos para começar</h2><p>Uma seleção de várias categorias, com o menor preço encontrado.</p></div>
    <Segmented aria-label="Ordenar produtos" value={tab} onChange={value => { setTab(String(value)); setCount(12); }} options={[{ label: 'Destaques', value: 'featured' }, { label: 'Menores preços', value: 'price' }]} /></header>
    {!available && <p className="notice" role="alert">Não foi possível carregar os produtos agora. <a href="/">Tentar novamente</a></p>}
    <div className="grid" id="featured-products">{pool.slice(0, count).map(card => <ProductCard key={card.id} card={card} products={all} />)}</div>
    <div className="more">{count < pool.length && <Button size="large" onClick={() => setCount(count + 12)}>Mostrar mais</Button>}<Button size="large" type="primary" href="/catalogo">Ver todo o catálogo<Icon name="arrow" size={18} /></Button></div>
  </section></Ui>;
}

export function Paths() {
  return <section className="wrap block paths" aria-label="Mais maneiras de escolher">{[['/comunidade', 'compare', 'Mais comparados', 'Os pares que outras pessoas colocaram lado a lado.'], ['/mais-acessados', 'chart', '50 mais acessados', 'Os produtos com mais visitas no site.'], ['/blog', 'bag', 'Guias de compra', 'O que conferir antes de escolher cada tipo de produto.']].map(([href, icon, title, text]) => <a key={href} href={href}><Icon name={icon} size={26} /><h2>{title}</h2><p>{text}</p><Icon name="arrow" size={20} className="go" /></a>)}<Disclosure /></section>;
}

/** Invitations to the WhatsApp group; both lead to the /grupo landing page. */
export function GroupStrip() {
  return <Ui><section className="wrap" aria-label="Grupo de ofertas no WhatsApp"><div className="g-strip"><span className="g-badge"><WhatsApp /></span><p><strong>Receba ofertas no seu WhatsApp</strong><span>Entre no nosso grupo. É gratuito e você sai quando quiser.</span></p><Button size="large" href="/grupo" data-group-promo="home_faixa">Saiba mais<Icon name="arrow" size={18} /></Button></div></section></Ui>;
}

export function GroupBanner() {
  return <Ui><section className="wrap block" aria-labelledby="group-title"><div className="g-promo"><div className="g-promo-copy"><h2 id="group-title">Não achou o preço que queria? Espere no grupo</h2>
    <p>Em {sentOn.slice(0, 5)}, seis ofertas enviadas no nosso WhatsApp somaram <b>{money(saved)}</b> de desconto.</p>
    <Button size="large" href="/grupo" data-group-promo="home_destaque"><WhatsApp />Saiba mais</Button><small>Entrada gratuita. Desconto sobre o preço anterior informado pela loja.</small></div>
    <ul>{[4, 0, 3].map(index => groupOffers[index]).map(item => <li key={item.image}><img src={photo(item.image)} alt="" width="326" height="326" loading="lazy" decoding="async" /><div><span>{item.name}</span><b>{money(item.now)}</b><em>-{item.off}%</em></div></li>)}</ul></div></section></Ui>;
}
