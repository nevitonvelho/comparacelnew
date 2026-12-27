import { useRef, useState } from 'react';
import Button from 'antd/es/button';
import Input from 'antd/es/input';
import Segmented from 'antd/es/segmented';
import Select from 'antd/es/select';
import Ui from './Ui';
import Icon from './Icon';
import { PairCard } from './Compare';
import { Crumbs, ProductCard } from './parts';
import { label } from './format';
import { categoryNames, publicProductSlug } from '../../../lib/product-model';
import { displayName } from '../../../lib/product-facts';
import type { PopularProduct } from '../../../lib/public-rankings';

const everything = { value: 'todas', label: 'Todas as categorias' };
export function Community({ initial }: { initial: any }) {
  const [items, setItems] = useState<any[]>(initial?.comparisons || []), [total, setTotal] = useState<number>(initial?.total || 0), [more, setMore] = useState(Boolean(initial?.hasMore)), [page, setPage] = useState(1);
  const [f, setF] = useState({ category: 'todas', period: 'all', query: '' }), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const version = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function load(v: typeof f, next = 1) {
    const current = ++version.current; setBusy(true); setError('');
    try { const response = await fetch('/api/popular-comparisons?' + new URLSearchParams({ category: v.category, period: v.period, q: v.query, page: String(next) })); if (!response.ok) throw Error(); const result = await response.json(); if (current !== version.current) return; setItems(next > 1 ? [...items, ...result.comparisons.filter((x: any) => !items.some(p => p.id === x.id))] : result.comparisons); setTotal(result.total); setMore(result.hasMore); setPage(next); }
    catch { if (current === version.current) setError('Não foi possível carregar as comparações.'); } finally { if (current === version.current) setBusy(false); }
  }
  function change(patch: Partial<typeof f>, wait = 0) { const next = { ...f, ...patch }; setF(next); clearTimeout(timer.current); timer.current = setTimeout(() => void load(next), wait); }
  return <Ui><main id="conteudo" className="wrap page"><Crumbs items={[{ label: 'Início', href: '/' }, { label: 'Comparações' }]} /><header className="page-head"><h1>As comparações mais buscadas</h1><p>Veja quais produtos outras pessoas colocaram lado a lado.</p></header>
    <div className="toolbar"><Input className="t-search" type="search" allowClear prefix={<Icon name="search" size={18} />} placeholder="Buscar comparação ou produto" aria-label="Buscar comparação" maxLength={120} value={f.query} onChange={e => change({ query: e.target.value }, 300)} /><Select aria-label="Categoria" value={f.category} onChange={category => change({ category })} options={[everything, ...Object.entries(categoryNames).map(([value, text]) => ({ value, label: text }))]} popupMatchSelectWidth={false} /><Segmented aria-label="Período" value={f.period} onChange={period => change({ period: String(period) })} options={[{ value: 'all', label: 'Todo o período' }, { value: '7d', label: '7 dias' }]} /></div>
    <p className="summary" role="status"><span><strong>{total}</strong> {total === 1 ? 'comparação' : 'comparações'}{busy && ', atualizando…'}</span></p>{error && <p className="notice" role="alert">{error} <button type="button" className="f-more" onClick={() => void load(f)}>Tentar de novo</button></p>}
    <div className={'pairs' + (busy ? ' is-loading' : '')}>{items.map((item, i) => <PairCard key={item.id} item={item} rank={i + 1} />)}</div>
    {!items.length && !busy && <div className="empty"><h2>Nenhuma comparação encontrada</h2><p>Tente outra busca ou monte a sua.</p></div>}
    <div className="more">{more && <Button size="large" loading={busy} onClick={() => void load(f, page + 1)}>Carregar mais</Button>}<Button size="large" type="primary" href="/comparar">Montar comparação</Button></div>
    <details className="fold"><summary>Como esse ranking funciona?</summary><p>A lista considera visitas reais, sem identificar visitantes. Um navegador pode registrar nova visita à mesma comparação após 30 minutos. A posição indica interesse e não qualidade.</p></details></main></Ui>;
}
export function Popular({ items }: { items: PopularProduct[] | null }) {
  const [category, setCategory] = useState('todas'), [query, setQuery] = useState(''), [sort, setSort] = useState('popular');
  const cards = (items || []).map(item => ({ rank: item.rank, views: item.views, card: { ...item.product, slug: publicProductSlug(item.product.id), shortName: displayName(item.product.name), facts: [], imageAlt: null, storeCount: 0, specCount: 0, offer: null } }));
  const categories = [...new Set(cards.map(item => item.card.category))], text = query.trim().toLocaleLowerCase('pt-BR');
  const shown = cards.filter(item => (category === 'todas' || item.card.category === category) && `${item.card.name} ${item.card.brand}`.toLocaleLowerCase('pt-BR').includes(text)).sort((a, b) => sort === 'price' ? (a.card.price ?? Infinity) - (b.card.price ?? Infinity) : sort === 'name' ? a.card.name.localeCompare(b.card.name, 'pt-BR') : a.rank - b.rank);
  return <Ui><main id="conteudo" className="wrap page"><Crumbs items={[{ label: 'Início', href: '/' }, { label: '50 mais acessados' }]} /><header className="page-head"><h1>Comparando celulares e mais: os 50 produtos mais acessados</h1><p>Está comparando celulares, TVs ou geladeiras e não sabe por onde começar? Esta é a lista do que os visitantes do Comparacel mais procuram, pela quantidade de visitas. Abra a ficha de cada modelo, <a href="/comparar">compare dois produtos lado a lado</a> ou veja <a href="/celulares">todos os celulares</a>.</p></header>
    <div className="toolbar"><Input className="t-search" type="search" allowClear prefix={<Icon name="search" size={18} />} placeholder="Buscar no ranking" aria-label="Buscar no ranking" value={query} onChange={e => setQuery(e.target.value)} /><Select aria-label="Categoria" value={category} onChange={setCategory} options={[everything, ...categories.map(value => ({ value, label: label(value) }))]} popupMatchSelectWidth={false} /><Select aria-label="Ordenar por" value={sort} onChange={setSort} options={[{ value: 'popular', label: 'Mais acessados' }, { value: 'price', label: 'Menor preço' }, { value: 'name', label: 'Nome' }]} popupMatchSelectWidth={false} /></div>
    {items === null && <p className="notice" role="alert">Ranking temporariamente indisponível.</p>}<div className="grid">{shown.map((item, i) => <ProductCard key={item.card.id} card={item.card} products={cards.map(c => c.card)} rank={item.rank} views={item.views} eager={i < 4} />)}</div>{items !== null && !shown.length && <div className="empty"><h2>Nenhum produto encontrado</h2><p>Tente outra categoria ou busca.</p></div>}
    <details className="fold"><summary>Como esse ranking funciona?</summary><p>A lista considera visitas reais, sem identificar visitantes. Um navegador pode registrar nova visita ao mesmo produto após 30 minutos. Produtos indisponíveis não entram na lista. A posição indica interesse e não qualidade.</p></details></main></Ui>;
}
