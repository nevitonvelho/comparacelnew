'use client';
import Link from '@/ui/link';
import { useEffect, useRef, useState } from 'react';
import { categoryNames } from '@/lib/product-model';
import type { RankedComparison } from '@/lib/public-rankings';
import { RankingPairCard } from './ranking-pair-card';
import { UiIcon } from './icons';
export type ComparisonListing = { comparisons: RankedComparison[]; total: number; hasMore: boolean };
type Listing = ComparisonListing & { key: string; page: number; error?: boolean };
export function PopularComparisons({ initial }: { initial: ComparisonListing | null }) {
  const [category, setCategory] = useState('todas'), [period, setPeriod] = useState('all'), [input, setInput] = useState(''), [query, setQuery] = useState(''), [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<Listing | null>(initial ? { ...initial, key: 'todas|all|', page: 1 } : null), [more, setMore] = useState(false), [moreError, setMoreError] = useState('');
  const first = useRef(true), key = `${category}|${period}|${query}`;
  useEffect(() => { const timer = setTimeout(() => setQuery(input.trim()), 300); return () => clearTimeout(timer); }, [input]);
  useEffect(() => {
    if (first.current && initial) { first.current = false; return; }
    first.current = false;
    const controller = new AbortController();
    void fetch('/api/popular-comparisons?' + new URLSearchParams({ category, period, q: query }), { signal: controller.signal }).then(async response => { if (!response.ok) throw new Error(); return response.json(); }).then(data => setState({ ...data, key, page: 1 })).catch(error => { if (error.name !== 'AbortError') setState({ key, comparisons: [], total: 0, hasMore: false, page: 1, error: true }); });
    return () => controller.abort();
  }, [category, period, query, key, refresh, initial]);
  const current = state?.key === key ? state : null;
  async function loadMore() {
    if (!current || more) return;
    setMore(true); setMoreError('');
    try {
      const response = await fetch('/api/popular-comparisons?' + new URLSearchParams({ category, period, q: query, page: String(current.page + 1) }));
      if (!response.ok) throw new Error();
      const data = await response.json();
      setState(old => old?.key === key ? { ...data, key, comparisons: [...old.comparisons, ...data.comparisons.filter((item: RankedComparison) => !old.comparisons.some(previous => previous.id === item.id))] } : old);
    } catch { setMoreError('Não foi possível carregar mais comparações. Tente novamente.'); } finally { setMore(false); }
  }
  return <section className="popular-comparisons ranking-explorer" aria-label="Comparações mais acessadas">
    <div className="ranking-toolbar"><label className="ranking-search"><UiIcon name="search" /><span className="sr-only">Buscar comparação</span><input value={input} onChange={event => setInput(event.target.value)} placeholder="Busque por produto ou marca" type="search" maxLength={120} /></label><label><span className="sr-only">Categoria</span><select aria-label="Categoria" value={category} onChange={event => setCategory(event.target.value)}><option value="todas">Todas as categorias</option>{Object.entries(categoryNames).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label><div className="ranking-period" role="group" aria-label="Período"><button aria-pressed={period === 'all'} onClick={() => setPeriod('all')}>Todo o período</button><button aria-pressed={period === '7d'} onClick={() => setPeriod('7d')}>Últimos 7 dias</button></div></div>
    <div className="ranking-chips" aria-label="Categorias em destaque">{Object.entries({ todas: 'Todas', celulares: 'Celulares', notebooks: 'Notebooks', televisoes: 'TVs', geladeiras: 'Geladeiras', 'ar-condicionado': 'Ar-condicionado' }).map(([id, name]) => <button key={id} aria-pressed={category === id} onClick={() => setCategory(id)}>{name}</button>)}</div>
    <div className="ranking-list-heading"><div><h2>Mais comparados</h2><p role="status" aria-live="polite">{current && !current.error ? `${current.total.toLocaleString('pt-BR')} comparações registradas${category !== 'todas' ? ` em ${categoryNames[category]}` : ''}` : 'Buscando comparações…'}</p></div><span><UiIcon name="chart" />Mais acessados primeiro</span></div>
    {!current ? <div className="ranking-pairs-grid" aria-label="Carregando comparações">{Array.from({ length: 6 }, (_, index) => <div className="ranking-card-skeleton" key={index}><span /><span /><span /></div>)}</div> : current.error ? <div className="ranking-empty" role="alert"><UiIcon name="refresh" /><h3>Não foi possível carregar as comparações</h3><p>Tente novamente em instantes.</p><button className="button secondary" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</button></div> : !current.comparisons.length ? <div className="ranking-empty"><UiIcon name="compare" /><h3>Nenhuma comparação encontrada</h3><p>Experimente outro produto, categoria ou período. Você também pode começar uma nova comparação.</p><Link className="button primary" href="/comparar">Comparar produtos<UiIcon name="right" /></Link></div> : <><div className="ranking-pairs-grid">{current.comparisons.map((item, index) => <RankingPairCard key={item.id} item={item} rank={index + 1} />)}</div><div className="ranking-load-more"><p>Exibindo {current.comparisons.length} de {current.total} comparações</p>{current.hasMore && <button className="button secondary" onClick={() => void loadMore()} disabled={more}>{more ? 'Carregando…' : 'Carregar mais comparações'}<UiIcon name="add" /></button>}{moreError && <p role="alert">{moreError}</p>}</div></>}
    <details className="ranking-method"><summary>Como esse ranking funciona?</summary><p>A lista mostra comparações realmente acessadas entre dois produtos da mesma categoria, sem identificar os visitantes. Um navegador pode registrar um acesso ao mesmo par a cada 30 minutos. “Todo o período” usa o histórico acumulado; “Últimos 7 dias” considera a atividade recente. Os dados são atualizados em até um minuto e consultados ao abrir a página ou alterar os filtros. Produtos indisponíveis ou removidos não entram na lista.</p></details>
  </section>;
}
