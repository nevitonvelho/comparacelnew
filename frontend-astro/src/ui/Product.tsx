import { lazy, Suspense, useState, type ReactNode } from 'react';
import Button from 'antd/es/button';
import Select from 'antd/es/select';
import Tag from 'antd/es/tag';
import Ui from './Ui';
import Icon from './Icon';
import { CompareButton, Crumbs, Disclosure, Editorial, LibraryButton, OfferButton, StoreMark, atStore } from './parts';
import { day, label, money } from './format';
import { specIcon } from '../lib/spec-icons';
import { comparisonSlug, publicProductSlug, shortProductName, specHasValue, type Offer, type Product } from '../../../lib/product-model';
import { purchaseOffers } from '../../../lib/product-offers';
import type { ProductOverview } from '../../../lib/product-overview';
import { displayName, productFacts } from '../../../lib/product-facts';

const Modal = lazy(() => import('antd/es/modal'));

export function Gallery({ name, url, alt }: { name: string; url: string | null; alt: string }) {
  const [open, setOpen] = useState(false), [used, setUsed] = useState(false), [failed, setFailed] = useState(false);
  if (!url || failed) return <div className="photo is-empty"><Icon name="image" size={44} /><span>Imagem indisponível</span></div>;
  return <Ui><button type="button" className="photo" aria-label={'Ampliar imagem de ' + name} onClick={() => { setUsed(true); setOpen(true); }}><img src={url} alt={alt || name} width="560" height="560" fetchPriority="high" onError={() => setFailed(true)} /></button>
    {used && <Suspense fallback={null}><Modal open={open} onCancel={() => setOpen(false)} footer={null} width={900} centered title={name}><img className="photo-big" src={url} alt={alt || name} width="900" height="900" /></Modal></Suspense>}</Ui>;
}
export function ProductActions({ product, others }: { product: { id: string; name: string; category: string }; others: { id: string; name: string; category: string }[] }) {
  return <Ui><div className="actions"><CompareButton product={product} products={[product, ...others]} full /><LibraryButton ids={[product.id]} /></div></Ui>;
}

export function OfferRows({ product, offers, position = 'product_offers', compact = false }: { product: { id: string; name: string }; offers: Offer[]; position?: string; compact?: boolean }) {
  if (!offers.length) return <p className="notice">Sem ofertas disponíveis no momento.</p>;
  return <ul className={'offers' + (compact ? ' is-compact' : '')}>{offers.map((offer, i) => <li key={offer.id} className={i === 0 && offers.length > 1 ? 'is-best' : undefined}>
    <span className="o-store"><StoreMark store={offer.store} height={compact ? 20 : 26} /><span><strong>{offer.store}</strong>{offer.variantName && offer.variantName !== product.name && <small>{offer.variantName}</small>}{offer.priceUpdatedAt && <small>Preço de {day(offer.priceUpdatedAt, { day: '2-digit', month: '2-digit' })}</small>}</span></span>
    <span className="o-price">{offer.priceFrom && <small className="from">a partir de </small>}<strong>{offer.price == null ? 'Consultar' : money(offer.price)}</strong>{offer.priceCondition === 'pix' && <small>no Pix</small>}</span>
    <OfferButton product={product} offer={offer} position={position} type={i === 0 || !compact ? 'primary' : 'default'} />
  </li>)}</ul>;
}
/** Hydrated only when the sheet groups versions and the visitor can filter them. */
export function VersionOffers({ product, offers }: { product: { id: string; name: string }; offers: Offer[] }) {
  const [version, setVersion] = useState('');
  const name = (offer: Offer) => offer.variantName || product.name, versions = [...new Set(offers.map(name))];
  return <Ui><div className="version"><span id="version-label">Versão</span><Select aria-labelledby="version-label" value={version} onChange={setVersion} options={[{ value: '', label: 'Todas as versões' }, ...versions.map(value => ({ value, label: value }))]} /></div><OfferRows product={product} offers={version ? offers.filter(offer => name(offer) === version) : offers} /></Ui>;
}

const type = (slug: string) => /ram/.test(slug) ? 'ram' : /sistema|operacional/.test(slug) ? 'system' : /tela|display|polegada/.test(slug) ? 'screen' : /bateria/.test(slug) ? 'battery' : /armazenamento|memoria-interna/.test(slug) ? 'storage' : /capacidade|litro/.test(slug) ? 'capacity' : /voltagem|tensao/.test(slug) ? 'voltage' : /potencia/.test(slug) ? 'power' : /consumo|eficiencia/.test(slug) ? 'energy' : /^cor\b/.test(slug) ? 'color' : slug;
const order = ['capacity', 'screen', 'ram', 'storage', 'battery', 'system', 'power', 'voltage', 'energy', 'color'];
const rank = (slug: string) => { const at = order.indexOf(type(slug)); return at < 0 ? (/ean|gtin|mpn|sku|codigo|modelo|marca|fabricante/.test(slug) ? 99 : 50) : at; };
export const PREVIEW = 12;

export function ProductPage({ product, alternatives, overview, gallery, actions, hasVersions = false, versions, history, engagement }: { product: Product; alternatives: Product[]; overview?: ProductOverview | null; gallery?: ReactNode; actions?: ReactNode; hasVersions?: boolean; versions?: ReactNode; history?: ReactNode; engagement?: ReactNode }) {
  if (product.identityReviewRequired) return <Ui><main id="conteudo" className="wrap page"><div className="empty"><h1>Identificação do produto em revisão</h1><p>As especificações e ofertas estão suspensas até a identificação do modelo ser conferida.</p><Button type="primary" href={'/' + product.category}>Ver produtos da categoria</Button></div></main></Ui>;
  const offers = purchaseOffers(product), best = offers[0];
  const perStore = offers.filter((offer, i) => i === offers.findIndex(other => other.store === offer.store));
  const saving = perStore.length > 1 && !product.familyGrouped && !best.priceFrom ? Math.round((perStore[1].price! - best.price!) * 100) / 100 : 0;
  const title = shortProductName(product.name, 70).replace(/…$/, ''), tail = product.name.slice(title.length), rest = tail.replace(/^[\s,.;:|–-]*/, '');
  // Same checked fields as the cards; sheets without enough of them fall back to the raw specs.
  const facts = productFacts(product, 6);
  const key = facts.length >= 3 ? facts.map(fact => ({ key: fact.label, name: fact.label, display: fact.value })) : product.specs.filter(spec => specHasValue(spec.display) && spec.display.length < 46 && rank(spec.slug) < 99).sort((a, b) => rank(a.slug) - rank(b.slug)).filter((spec, i, all) => i === all.findIndex(other => type(other.slug) === type(spec.slug))).slice(0, 6);
  const groups = [...new Set(product.specs.map(spec => spec.group))], description = product.description?.trim() || '';
  const pros = product.highlights.filter(item => item.kind === 'pro'), cons = product.highlights.filter(item => item.kind === 'con');
  const faq = [best ? [`Onde conferir o preço de ${shortProductName(product.name)}?`, 'Abra o site da loja nas ofertas desta página para confirmar o preço, o frete e a disponibilidade.'] : [`Por que ${shortProductName(product.name)} está sem oferta?`, 'Nenhuma loja acompanhada pelo Comparacel tem este produto disponível agora. A ficha continua no ar para consulta e comparação.'], ['O menor preço inclui frete e parcelamento?', 'Não. Comparamos preços cadastrados. Frete e condições de pagamento devem ser confirmados na loja.'], ['O Comparacel vende ou entrega os produtos?', 'A compra, o pagamento, a entrega e o atendimento são responsabilidade da loja escolhida. Podemos receber comissão pelos links de afiliados.']];
  return <Ui><main id="conteudo" className="wrap page product" data-page-type="product">
    <Crumbs items={[{ label: 'Início', href: '/' }, { label: label(product.category), href: '/' + product.category }, { label: title }]} />
    <section className="pd-top">
      <div className="pd-photo">{gallery}</div>
      <div className="pd-info"><div className="pd-title"><p className="p-brand">{product.brand}</p><h1 data-analytics-view="product_view" data-product-id={product.id} data-product-name={product.name}>{title}{rest && <span className="pd-rest">{tail.slice(0, tail.length - rest.length) || ' '}{rest}</span>}</h1>
        {actions}</div><div className="pd-more">
        {key.length > 0 && <dl className="pd-key">{key.map(spec => <div key={spec.key}><Icon name={specIcon(spec.name)} size={20} /><dt>{spec.name}</dt><dd>{spec.display}</dd></div>)}</dl>}
        <a className="pd-jump" href="#ficha-produto">Ver as {product.specCount ?? product.specs.length} especificações</a></div></div>
      <aside className="buy" aria-label="Resumo de ofertas">{best ? <>
        <p className="buy-label">{perStore.length > 1 ? `Menor preço em ${perStore.length} lojas` : 'Preço encontrado'}</p><p className="buy-price">{best.priceFrom && <small className="from">a partir de </small>}{money(best.price!)}</p>
        <p className="buy-at"><StoreMark store={best.store} height={22} />{best.store}{best.priceCondition === 'pix' ? ', à vista no Pix' : ''}</p>
        {saving >= 1 && <Tag className="lime-tag">{money(saving)} a menos que {atStore(perStore[1].store)}</Tag>}
        <OfferButton product={product} offer={best} position="product_hero" size="large" block text={'Ver oferta ' + atStore(best.store)} />
        {perStore.length > 1 && <ul className="buy-others">{perStore.slice(1, 4).map(offer => <li key={offer.id}><StoreMark store={offer.store} height={18} /><span>{offer.store}</span><b>{offer.priceFrom && <small className="from">a partir de </small>}{money(offer.price!)}</b><OfferButton product={product} offer={offer} position="product_quick_offers" size="small" type="default" text="Ver" /></li>)}</ul>}
        <p className="buy-note">Confirme preço, frete e versão no anúncio.{best.priceUpdatedAt && ` Preço de ${day(best.priceUpdatedAt)}.`}</p></> : <><p className="buy-price is-muted">Sem oferta agora</p><p>Consulte a ficha e veja outros produtos da categoria.</p><Button type="primary" block href={'/' + product.category}>Ver {label(product.category).toLocaleLowerCase('pt-BR')}</Button></>}</aside>
    </section>
    <nav className="jump" aria-label="Informações do produto"><a href="#ofertas-produto">Ofertas</a><a href="#historico-produto">Histórico de preços</a><a href="#ficha-produto">Ficha técnica</a>{alternatives.length > 0 && <a href="#alternativas-produto">Alternativas</a>}<a href="#duvidas-produto">Dúvidas</a><a href="#avaliacoes-produto">Opiniões</a></nav>
    <section id="ofertas-produto" className="block"><header className="sec-head"><div><h2>Ofertas por loja</h2>{product.familyGrouped && <p>Esta página reúne versões da mesma linha. Confira capacidade, cor e voltagem no anúncio.</p>}</div></header>{hasVersions ? versions : <OfferRows product={product} offers={offers} />}<Disclosure /></section>
    <section id="historico-produto" className="block">{history}</section>
    {(pros.length > 0 || cons.length > 0) && <section id="decisao-produto" className="block"><h2>O que considerar antes de comprar</h2><div className="proscons">{pros.length > 0 && <div className="is-pro"><h3>Vantagens</h3><ul>{pros.map((item, i) => <li key={i}>{item.text}</li>)}</ul></div>}{cons.length > 0 && <div className="is-con"><h3>Pontos de atenção</h3><ul>{cons.map((item, i) => <li key={i}>{item.text}</li>)}</ul></div>}</div></section>}
    <section id="ficha-produto" className="block"><h2>Ficha técnica</h2>{product.qualityWarnings?.map((warning, i) => <p key={i} className="notice">{warning} Os valores divergentes foram omitidos.</p>)}
      <div className="sheet">{groups.map((group, index) => { const rows = product.specs.filter(spec => spec.group === group).sort((a, b) => a.order - b.order); const line = (spec: Product['specs'][number]) => <div key={spec.key}><dt>{spec.name}</dt><dd>{spec.display}</dd></div>; return <details key={group} className="fold" open={index < 2}><summary>{group}<small>{rows.length}</small></summary><dl>{rows.slice(0, PREVIEW).map(line)}</dl>{rows.length > PREVIEW && <details className="fold-more"><summary>Ver mais {rows.length - PREVIEW} especificações</summary><dl>{rows.slice(PREVIEW).map(line)}</dl></details>}</details>; })}</div>{!groups.length && <p>A ficha técnica deste produto ainda não foi cadastrada.</p>}</section>
    {overview && <section id="resumo-produto" className="block prose"><h2>Resumo da ficha e do preço</h2>{overview.paragraphs.map((text, i) => <p key={i}>{text}</p>)}{overview.peers.length > 0 && <><h3>{overview.peersLabel}</h3><ul>{overview.peers.map(item => <li key={item.href}><a href={item.href}>{item.name}</a>, {money(item.price)}</li>)}</ul></>}</section>}
    {description && <section className="block prose"><h2>Sobre este produto</h2>{description.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}</section>}
    {alternatives.length > 0 && <section id="alternativas-produto" className="block"><h2>Compare com outras opções</h2><div className="alts">{alternatives.map(item => { const diff = item.price != null && best?.price != null ? Math.round((item.price - best.price) * 100) / 100 : 0; return <article key={item.id}><a href={'/produto/' + publicProductSlug(item.id)}>{item.imageUrl && <img src={item.imageUrl} alt="" width="160" height="140" loading="lazy" decoding="async" />}<h3 title={item.name}>{displayName(item.name)}</h3></a><strong>{item.price == null ? 'Consultar preço' : money(item.price)}</strong>{diff !== 0 && <small>{diff < 0 ? money(-diff) + ' mais barato' : money(diff) + ' mais caro'}</small>}<Button href={'/comparar/' + comparisonSlug([product.id, item.id])} aria-label={'Comparar com ' + item.name}><Icon name="compare" size={16} />Comparar os dois</Button></article>; })}</div></section>}
    <section id="duvidas-produto" className="block"><h2>Perguntas frequentes</h2>{faq.map(([question, answer]) => <details key={question} className="fold"><summary>{question}</summary><p>{answer}</p></details>)}</section>
    <Editorial sections={product.seoSections} links={product.seoLinks} />
    <section id="avaliacoes-produto" className="block"><h2>Opinião da comunidade</h2>{engagement}</section>
    {best && <aside className="sticky-buy" aria-label="Melhor oferta"><div><strong>{money(best.price!)}</strong><span>{best.store}</span></div><OfferButton product={product} offer={best} position="product_sticky" /></aside>}
  </main></Ui>;
}
