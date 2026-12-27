import { useEffect, useState } from 'react';
import Button from 'antd/es/button';
import Tag from 'antd/es/tag';
import Icon from './Icon';
import { money, storeLogo } from './format';
import { choose, initSession, library, libraryReady, notice, selection, session, toggleLibrary, type LibraryKind } from './store';
import { useStore } from './mini-store';
import { offerRedirectHref } from '../../../lib/affiliate-click';
import type { ListingCard } from '../../../lib/catalog-listing';
import type { Product } from '../../../lib/product-model';

export function StoreMark({ store, height = 22 }: { store: string; height?: number }) {
  const logo = storeLogo(store);
  return logo ? <img className="store-mark" src={logo} alt="" width={Math.round(height * 2.4)} height={height} style={{ height }} loading="lazy" /> : <span className="store-mark is-text" aria-hidden="true">{store.slice(0, 2).toUpperCase()}</span>;
}

/** "na Amazon", "no Mercado Livre". */
export const atStore = (store: string) => (/^(amazon|shopee|magalu)/i.test(store) ? 'na ' : /^mercado/i.test(store) ? 'no ' : 'em ') + store;

type OfferLink = { product: { id: string; name: string }; offer: { id: string; store: string; price?: number | null }; position: string; view?: boolean; text?: string; block?: boolean; size?: 'small' | 'middle' | 'large'; type?: 'primary' | 'default' };
/**
 * The only purchase link of the interface. The data attributes feed GTM, the Meta Pixel
 * and the click table (lib/analytics.ts); href always goes through /api/oferta.
 */
export function OfferButton({ product, offer, position, view = true, text = 'Ver oferta', block, size, type = 'primary' }: OfferLink) {
  return <Button type={type} block={block} size={size} className="offer-link" href={offerRedirectHref(product.id, offer.id, position)} target="_blank" rel="sponsored noopener noreferrer"
    data-affiliate-link="" {...(view ? { 'data-analytics-view': 'offer_view' } : {})} data-product-id={product.id} data-product-name={product.name} data-offer-id={offer.id} data-merchant={offer.store} data-button-position={position}
    aria-label={`${text} de ${product.name} na loja ${offer.store}${offer.price != null ? ' por ' + money(offer.price) : ''}`}>{text}<Icon name="external" size={15} /></Button>;
}

export function LibraryButton({ kind = 'likedProducts', ids, compact = false }: { kind?: LibraryKind; ids: string[]; compact?: boolean }) {
  const items = useStore(library)[kind], account = useStore(session), ready = useStore(libraryReady);
  const [busy, setBusy] = useState(false);
  useEffect(initSession, []);
  const key = [...ids].sort().join('|');
  const active = items.some(item => [...item.productIds].sort().join('|') === key);
  const saving = kind === 'savedComparisons';
  const name = saving ? (active ? 'Remover comparação salva' : 'Salvar comparação') : kind === 'likedProducts' ? (active ? 'Remover produto dos favoritos' : 'Favoritar produto') : (active ? 'Remover comparação dos favoritos' : 'Favoritar comparação');
  async function toggle() {
    setBusy(true);
    try { await toggleLibrary(kind, ids); } catch (error) { notice.set(error instanceof Error ? error.message : 'Não foi possível salvar.'); } finally { setBusy(false); }
  }
  return <Button className={'fav' + (active ? ' is-active' : '')} aria-label={name} aria-pressed={active} disabled={busy || Boolean(account.user && !ready)} onClick={toggle}>
    <Icon name={saving ? 'tag' : 'heart'} size={18} />{!compact && <span>{saving ? (active ? 'Comparação salva' : 'Salvar comparação') : active ? 'Favoritado' : 'Favoritar'}</span>}
  </Button>;
}

export function CompareButton({ product, products, full = false }: { product: { id: string; name: string; category: string }; products: { id: string; name: string; category: string }[]; full?: boolean }) {
  const selected = useStore(selection).includes(product.id);
  useEffect(initSession, []);
  return <Button className={'compare' + (selected ? ' is-active' : '')} aria-pressed={selected} aria-label={(selected ? 'Remover da comparação: ' : 'Comparar: ') + product.name} title={selected ? 'Na comparação' : 'Comparar'} onClick={() => choose(product as Product, products as Product[])}>
    <Icon name={selected ? 'check' : 'compare'} size={17} />{full && <span>{selected ? 'Na comparação' : 'Comparar'}</span>}
  </Button>;
}

/** The one spec a card keeps: the size that sets the price, and only when the visible name leaves it out. */
function cardSize({ facts, shortName }: ListingCard) {
  const size = facts.find(fact => /^(Armazenamento|Capacidade|Lava)$/.test(fact.label))?.value;
  const digits = (text: string): string[] => text.replace(/\.(?=\d{3})/g, '').match(/\d+(?:,\d+)?/g) || [];
  return size && !digits(shortName).includes(digits(size)[0]) ? size : null;
}

export function ProductCard({ card, products, position = 'product_card', rank, views, eager = false }: { card: ListingCard; products: ListingCard[]; position?: string; rank?: number; views?: number; eager?: boolean }) {
  const href = '/produto/' + card.slug;
  return <article className="p-card" data-product-id={card.id}>
    <a className="p-photo" href={href} tabIndex={-1} aria-hidden="true">{card.imageUrl ? <img src={card.imageUrl} alt={card.imageAlt || card.name} width="240" height="200" loading={eager ? 'eager' : 'lazy'} decoding="async" /> : <Icon name="image" size={34} />}</a>
    <div className="p-tools"><LibraryButton ids={[card.id]} compact /><CompareButton product={card} products={products} /></div>
    {rank != null && <Tag className="p-rank">{rank}º{views != null && <span> · {views.toLocaleString('pt-BR')} visitas</span>}</Tag>}
    <div className="p-body">
      <span className="p-brand">{[card.brand, cardSize(card)].filter(Boolean).join(' · ')}</span>
      <h3 className="p-name"><a href={href} title={card.name}>{card.shortName}</a></h3>
      <div className="p-buy">
        <p className="p-price">{card.price != null ? <><small>{card.storeCount > 1 ? `Menor preço em ${card.storeCount} lojas` : 'Preço encontrado'}{card.offer?.priceFrom && ', a partir de'}</small><strong>{money(card.price)}</strong></> : <strong className="is-muted">Confira as ofertas</strong>}</p>
        {card.offer && <p className="p-store"><StoreMark store={card.offer.store} height={18} /><span>{card.offer.store}{card.offer.priceCondition === 'pix' ? ' · no Pix' : ''}</span></p>}
        {card.offer ? <OfferButton product={card} offer={card.offer} position={position} block /> : <Button type="primary" block href={href}>Ver ficha e ofertas</Button>}
      </div>
    </div>
  </article>;
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return <nav className="crumbs" aria-label="Caminho da página"><ol>{items.map((item, index) => <li key={index}>{item.href ? <a href={item.href}>{item.label}</a> : <span aria-current="page">{item.label}</span>}</li>)}</ol></nav>;
}
export function Editorial({ sections, links }: { sections?: any[]; links?: any[] }) {
  return <>{sections?.length ? <section className="prose block">{sections.map((section, i) => <section key={i}><h2>{section.heading || section.title}</h2>{String(section.body || section.text || '').split(/\n\s*\n/).map((paragraph, j) => <p key={j}>{paragraph}</p>)}</section>)}</section> : null}
    {links?.length ? <nav className="link-row" aria-label="Continue sua pesquisa">{links.map((link, i) => <Button key={i} href={link.path || link.href || link.url}>{link.label || link.title}</Button>)}</nav> : null}</>;
}
export const Disclosure = () => <p className="disclosure">Podemos receber comissão pelas compras nos links das lojas, sem custo extra para você. Preço, frete e disponibilidade podem mudar: confirme no anúncio.</p>;
