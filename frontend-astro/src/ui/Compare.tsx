import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Button from 'antd/es/button';
import Input from 'antd/es/input';
import Tag from 'antd/es/tag';
import Ui from './Ui';
import Icon from './Icon';
import { OfferRows } from './Product';
import { Crumbs, Disclosure, Editorial, LibraryButton } from './parts';
import { label, money } from './format';
import { initSession, selection } from './store';
import { specIcon } from '../lib/spec-icons';
import { comparisonFacts } from '../../../lib/comparison-quality';
import { comparisonRows, comparisonSection, comparisonSlug, publicProductSlug, shortProductName, specHasValue, type Product } from '../../../lib/product-model';
import { purchaseOffers } from '../../../lib/product-offers';

export function CompareActions({ ids }: { ids: string[] }) {
  const [status, setStatus] = useState(''), [url, setUrl] = useState('');
  async function share() { const link = location.origin + '/comparar/' + comparisonSlug(ids); try { await navigator.clipboard.writeText(link); setStatus('Link copiado!'); } catch { setUrl(link); setStatus('Copie o link para compartilhar.'); } }
  return <Ui><div className="actions"><Button href="/comparar" onClick={() => selection.set(ids)}><Icon name="compare" size={17} />Trocar produtos</Button><LibraryButton kind="savedComparisons" ids={ids} /><LibraryButton kind="likedComparisons" ids={ids} /><Button onClick={() => void share()}><Icon name="external" size={16} />Compartilhar</Button><span role="status">{status}</span>{url && <Input readOnly value={url} aria-label="Link da comparação" />}</div></Ui>;
}

export function ComparePage({ a, b, seo, actions, engagement }: { a: Product; b: Product; seo?: any; actions?: ReactNode; engagement?: ReactNode }) {
  const crumbs = <Crumbs items={[{ label: 'Início', href: '/' }, { label: 'Comparações', href: '/comunidade' }, { label: `${shortProductName(a.name, 40)} e ${shortProductName(b.name, 40)}` }]} />;
  if (a.identityReviewRequired || b.identityReviewRequired) return <Ui><main id="conteudo" className="wrap page" data-page-type="comparison">{crumbs}<div className="empty"><h1>Identificação dos produtos em revisão</h1><p>As especificações e ofertas estão suspensas até a conferência.</p><Button type="primary" href="/comparar">Escolher outros produtos</Button></div></main></Ui>;
  const rows = comparisonRows(a, b).map(row => ({ ...row, section: comparisonSection(row) })), groups = [...new Set(rows.map(row => row.section))], facts = comparisonFacts(a, b);
  const pair = [a, b], names = pair.map(p => shortProductName(p.name)), offers = pair.map(purchaseOffers), prices = offers.map(list => list[0]?.price ?? null);
  const gap = prices[0] != null && prices[1] != null ? Math.abs(prices[0] - prices[1]) : 0, cheaper = gap ? (prices[0]! < prices[1]! ? 0 : 1) : -1;
  return <Ui><main id="conteudo" className="wrap page compare-page" data-page-type="comparison" data-analytics-view="comparison_view" data-comparison-id={comparisonSlug([a.id, b.id])}>
    {crumbs}<header className="page-head"><h1>{names[0]} <span>ou</span> {names[1]}</h1><p>{facts.differences.length ? `${facts.differences.length} diferenças confirmadas nas fichas` : 'Preços e fichas lado a lado'}{gap ? ` e ${money(gap)} de diferença no preço.` : '.'}</p></header>{actions}
    <section id="visao-geral" className="versus">{pair.map((p, i) => <article key={p.id} className={i === cheaper ? 'is-best' : undefined}><a className="v-photo" href={'/produto/' + publicProductSlug(p.id)}>{p.imageUrl && <img src={p.imageUrl} alt={p.imageAlt || p.name} width="280" height="240" fetchPriority="high" />}</a><p className="p-brand">{p.brand}</p><h2><a href={'/produto/' + publicProductSlug(p.id)} title={p.name}>{names[i]}</a></h2><p className="v-price">{prices[i] == null ? 'Sem oferta agora' : <>{offers[i][0].priceFrom && <small className="from">a partir de </small>}{money(prices[i]!)}</>}</p>{i === cheaper && <Tag className="lime-tag">Menor preço</Tag>}</article>)}<span className="duel-vs" aria-hidden="true">VS</span></section>
    {facts.differences.length > 0 && <section id="diferencas" className="block"><h2>Principais diferenças</h2><ul className="diffs">{facts.differences.slice(0, 8).map(fact => <li key={fact.key}><Icon name={specIcon(fact.name)} size={20} /><strong>{fact.name}</strong><span className={fact.winner === 'a' ? 'better' : undefined}><small>{names[0]}</small>{fact.a}</span><span className={fact.winner === 'b' ? 'better' : undefined}><small>{names[1]}</small>{fact.b}</span></li>)}</ul></section>}
    <section id="ofertas" className="block"><h2>Onde comprar</h2><div className="two">{pair.map((p, i) => <div key={p.id}><h3 title={p.name}>{names[i]}</h3><OfferRows product={p} offers={offers[i]} position="comparison_offers" compact /></div>)}</div><Disclosure /></section>
    <section id="ficha" className="block specs"><header className="sec-head"><div><h2>Ficha técnica completa</h2><p>O traço indica informação ausente no cadastro. O destaque segue o critério numérico cadastrado, não um teste de desempenho.</p></div><label className="only"><input type="checkbox" id="only-diff" />Só diferenças</label></header>
      {groups.map((group, index) => <details key={group} className="fold" open id={'spec-group-' + index}><summary>{group}<small>{rows.filter(row => row.section === group).length}</small></summary><table><caption className="sr">{group}: {a.name} e {b.name}</caption><thead><tr><th scope="col">Característica</th><th scope="col">{names[0]}</th><th scope="col">{names[1]}</th></tr></thead><tbody>{rows.filter(row => row.section === group).map(row => <tr key={row.key} className={specHasValue(row.a) && specHasValue(row.b) && row.a !== row.b ? undefined : 'same'}><th scope="row">{row.name}</th><td className={row.winner === 'a' ? 'better' : undefined}>{row.a}{row.winner === 'a' && <span className="sr">, vantagem pelo critério cadastrado</span>}</td><td className={row.winner === 'b' ? 'better' : undefined}>{row.b}{row.winner === 'b' && <span className="sr">, vantagem pelo critério cadastrado</span>}</td></tr>)}</tbody></table></details>)}
      {!rows.length && <p>As fichas técnicas destes produtos ainda não foram cadastradas.</p>}{facts.missing.length > 0 && <p className="disclosure">{facts.missing.length} características estão sem informação em uma das fichas e não contam como diferenças.{(a.familyGrouped || b.familyGrouped) && ' Há versões agrupadas: confira capacidade, cor e voltagem no anúncio.'}</p>}</section>
    <Editorial sections={seo?.sections} links={seo?.internalLinks} />{seo?.description && <section className="prose block"><h2>Sobre esta comparação</h2><p>{seo.description}</p></section>}{engagement}
  </main></Ui>;
}

type Item = { id: string; slug: string; name: string; brand: string; category: string; imageUrl: string; price: number | null; stores: number };
export function Builder() {
  const [slots, setSlots] = useState<(Item | null)[]>([null, null]), [queries, setQueries] = useState(['', '']), [results, setResults] = useState<Item[][]>([[], []]), [searching, setSearching] = useState([false, false]), [error, setError] = useState(''), [popular, setPopular] = useState<any[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]), aborters = useRef<(AbortController | undefined)[]>([]);
  const at = <T,>(list: T[], index: number, value: T) => list.map((item, i) => i === index ? value : item);
  useEffect(() => {
    initSession();
    const ids = selection.get().filter(Boolean).slice(0, 2);
    if (ids.length) fetch('/api/catalog/search?ids=' + encodeURIComponent(ids.join(','))).then(r => r.ok ? r.json() : null).then(data => { if (data?.products) setSlots([data.products[0] || null, data.products[1] || null]); }).catch(() => {});
    fetch('/api/popular-comparisons?category=todas&period=all').then(r => r.ok ? r.json() : null).then(data => setPopular((data?.comparisons || []).slice(0, 4))).catch(() => {});
    return () => timers.current.forEach(clearTimeout);
  }, []);
  const both = slots[0] && slots[1] && slots[0].id !== slots[1].id, category = slots[0]?.category || slots[1]?.category || '';
  function put(index: number, item: Item | null) { const next = at(slots, index, item); setSlots(next); setQueries(q => at(q, index, '')); setResults(r => at(r, index, [])); selection.set(next.filter(Boolean).map(i => i!.id)); }
  function search(index: number, value: string) {
    setQueries(q => at(q, index, value)); clearTimeout(timers.current[index]); aborters.current[index]?.abort();
    if (value.trim().length < 2) { setResults(r => at(r, index, [])); setSearching(s => at(s, index, false)); return; }
    setSearching(s => at(s, index, true));
    timers.current[index] = setTimeout(async () => {
      const aborter = aborters.current[index] = new AbortController(), other = slots[1 - index], params = new URLSearchParams({ q: value.trim(), limit: '8' });
      if (other) { params.set('category', other.category); params.set('exclude', other.id); }
      try { const response = await fetch('/api/catalog/search?' + params, { signal: aborter.signal }); if (!response.ok) throw Error(); const data = await response.json(); setResults(r => at(r, index, data.products || [])); setError(''); setSearching(s => at(s, index, false)); }
      catch (e) { if ((e as Error).name !== 'AbortError') { setError('Não foi possível buscar agora. Tente novamente.'); setSearching(s => at(s, index, false)); } }
    }, 220);
  }
  function keys(index: number, event: KeyboardEvent) { if (event.key === 'Enter' && results[index][0]) { event.preventDefault(); put(index, results[index][0]); } if (event.key === 'Escape') search(index, ''); }
  return <Ui><section className="builder" aria-label="Monte sua comparação"><div className="versus">{slots.map((item, index) => <article key={index} className={item ? undefined : 'is-open'}>{item ? <><span className="v-photo">{item.imageUrl && <img src={item.imageUrl} alt="" width="240" height="200" />}</span><p className="p-brand">{item.brand}</p><h2>{item.name}</h2><p className="v-price">{item.price == null ? 'Consultar preço' : money(item.price)}</p><Button onClick={() => put(index, null)}>Trocar</Button></>
    : <><h2>{index === 0 ? 'Primeiro produto' : 'Segundo produto'}</h2><Input type="search" size="large" prefix={<Icon name="search" size={19} />} placeholder={slots[1 - index] ? `Buscar em ${label(category).toLowerCase()}` : 'Nome, marca ou modelo'} aria-label={'Buscar produto ' + (index + 1)} autoComplete="off" value={queries[index]} onChange={e => search(index, e.target.value)} onKeyDown={e => keys(index, e)} />
      {queries[index].trim().length >= 2 ? <div className="b-results">{results[index].length ? results[index].map(result => <button type="button" key={result.id} onClick={() => put(index, result)}>{result.imageUrl ? <img src={result.imageUrl} alt="" width="48" height="48" /> : <Icon name="image" />}<span><strong>{result.name}</strong><small>{label(result.category)}</small></span><b>{result.price == null ? '—' : money(result.price)}</b></button>) : <p role="status">{searching[index] ? 'Buscando…' : 'Nenhum produto encontrado. Tente outro nome ou modelo.'}</p>}</div> : <p className="b-hint">{slots[1 - index] ? `Mostramos só ${label(category).toLowerCase()}, para a comparação fazer sentido.` : 'Digite ao menos duas letras para buscar no catálogo.'}</p>}</>}</article>)}<span className="duel-vs" aria-hidden="true">VS</span></div>
    <div className="b-go"><p role="status">{error || (both ? 'Tudo pronto.' : `${slots.filter(Boolean).length} de 2 produtos escolhidos`)}</p><Button type="primary" size="large" disabled={!both} href={both ? '/comparar/' + comparisonSlug([slots[0]!.id, slots[1]!.id]) : undefined}>Comparar agora<Icon name="arrow" size={18} /></Button></div></section>
    {popular.length > 0 && <section className="block"><h2>Ou comece por uma comparação popular</h2><div className="pairs">{popular.map(item => <PairCard key={item.id} item={item} />)}</div></section>}</Ui>;
}
export function PairCard({ item, rank }: { item: any; rank?: number }) {
  return <article className="pair">{rank != null && <span className="pair-rank">{rank}º</span>}<a href={'/comparar/' + item.id}><span className="pair-photos">{item.products.map((p: any) => <span key={p.id}>{p.imageUrl && <img src={p.imageUrl} alt="" width="120" height="110" loading="lazy" decoding="async" />}</span>)}</span><span className="pair-names">{item.products.map((p: any, i: number) => <span key={p.id}><strong>{shortProductName(p.name, 52)}</strong><b>{p.price == null ? 'Consultar' : money(p.price)}</b>{i === 0 && <i aria-hidden="true">ou</i>}</span>)}</span></a><footer><span>{label(item.category)}</span>{item.views > 0 && <span>{Number(item.views).toLocaleString('pt-BR')} visitas</span>}</footer></article>;
}
export function CompareStart({ children }: { children?: ReactNode }) {
  return <main id="conteudo" className="wrap page" data-page-type="comparison"><Crumbs items={[{ label: 'Início', href: '/' }, { label: 'Comparar produtos' }]} /><header className="page-head"><h1>Comparar produtos lado a lado</h1><p>Escolha dois modelos e veja preços, especificações e diferenças.</p></header>{children}</main>;
}
