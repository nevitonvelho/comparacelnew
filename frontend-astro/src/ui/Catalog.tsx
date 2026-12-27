import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import Button from 'antd/es/button';
import Checkbox from 'antd/es/checkbox';
import Input from 'antd/es/input';
import Select from 'antd/es/select';
import Switch from 'antd/es/switch';
import Tag from 'antd/es/tag';
import Ui from './Ui';
import Icon from './Icon';
import { Crumbs, ProductCard, StoreMark } from './parts';
import { integer, label as categoryLabel, money } from './format';
import type { Listing, ListingQuery } from '../../../lib/catalog-listing';
import type { CategoryGuide } from '../lib/category-guide';

const Drawer = lazy(() => import('antd/es/drawer'));
type Filters = { q: string; category: string; brands: string[]; stores: string[]; min: string; max: string; multi: boolean; sort: NonNullable<ListingQuery['sort']> };
type Props = { data: any; categories: { id: string; name: string }[]; pagination?: { href: string; label: string; current: boolean }[]; editorial?: CategoryGuide | null };
const sorts = [{ value: 'relevance', label: 'Mais relevantes' }, { value: 'price', label: 'Menor preço' }, { value: 'price-desc', label: 'Maior preço' }, { value: 'stores', label: 'Mais lojas' }, { value: 'name', label: 'Nome A–Z' }];
const toggle = (list: string[], value: string) => list.includes(value) ? list.filter(item => item !== value) : [...list, value];

export default function Catalog({ data, categories, pagination = [], editorial = null }: Props) {
  const fixedCategory: string = data.defaultCategory && data.defaultCategory !== 'todas' ? data.defaultCategory : '', fixedBrand: string = data.defaultBrand || '';
  const [f, setF] = useState<Filters>({ q: data.query?.q || '', category: fixedCategory || data.query?.category || '', brands: data.query?.brands || [], stores: data.query?.stores || [], min: data.query?.min != null ? String(data.query.min) : '', max: data.query?.max != null ? String(data.query.max) : '', multi: Boolean(data.query?.multiStore), sort: data.query?.sort || 'relevance' });
  const [listing, setListing] = useState<Listing>(data.listing), [products, setProducts] = useState(data.listing.products as Listing['products']);
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [sheet, setSheet] = useState(false), [used, setUsed] = useState(false);
  const [brandSearch, setBrandSearch] = useState(''), [allBrands, setAllBrands] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), controller = useRef<AbortController>(undefined), version = useRef(0);
  useEffect(() => () => { clearTimeout(timer.current); controller.current?.abort(); }, []);
  const names = Object.fromEntries(categories.map(c => [c.id, c.name])), label = (id: string) => names[id] || categoryLabel(id);
  const heading: string = data.heading || (fixedBrand ? 'Produtos ' + fixedBrand : f.category ? label(f.category) : 'Todos os produtos');

  function params(v: Filters, page = 1) {
    const p = new URLSearchParams();
    if (v.q.trim()) p.set('q', v.q.trim());
    if (v.category) p.set('categoria', v.category);
    if (v.brands.length) p.set('marca', v.brands.join(','));
    if (v.stores.length) p.set('loja', v.stores.join(','));
    if (v.min) p.set('min', v.min); if (v.max) p.set('max', v.max);
    if (v.multi) p.set('lojas', '2');
    if (v.sort !== 'relevance') p.set('ordem', v.sort);
    if (page > 1) p.set('pagina', String(page));
    return p;
  }
  async function load(v: Filters, append = false) {
    const current = ++version.current; controller.current?.abort(); const aborter = controller.current = new AbortController();
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/catalog/list?' + params(v, append ? listing.page + 1 : 1), { signal: aborter.signal });
      if (!response.ok) throw Error();
      const next: Listing = await response.json();
      if (current !== version.current) return;
      setListing(next); setProducts(append ? [...products, ...next.products] : next.products);
      if (!append) {
        const p = params(v); if (fixedCategory) p.delete('categoria'); if (fixedBrand && v.brands.length === 1 && v.brands[0] === fixedBrand) p.delete('marca');
        const query = p.toString(); history.replaceState(history.state, '', location.pathname + (query ? '?' + query : ''));
      }
    } catch (e) { if ((e as Error).name !== 'AbortError' && current === version.current) setError('Não foi possível atualizar os produtos.'); }
    finally { if (current === version.current) setLoading(false); }
  }
  function change(patch: Partial<Filters>, wait = 0) { const next = { ...f, ...patch }; setF(next); clearTimeout(timer.current); timer.current = setTimeout(() => void load(next), wait); }
  const clearAll = () => change({ q: '', category: fixedCategory, brands: fixedBrand ? [fixedBrand] : [], stores: [], min: '', max: '', multi: false, sort: 'relevance' });

  const chips: { key: string; text: string; patch: Partial<Filters> }[] = [
    ...(f.q ? [{ key: 'q', text: `“${f.q}”`, patch: { q: '' } }] : []),
    ...(!fixedCategory && f.category ? [{ key: 'c', text: label(f.category), patch: { category: '' } }] : []),
    ...f.brands.filter(b => b !== fixedBrand).map(b => ({ key: 'b' + b, text: b, patch: { brands: f.brands.filter(x => x !== b) } })),
    ...f.stores.map(s => ({ key: 's' + s, text: s, patch: { stores: f.stores.filter(x => x !== s) } })),
    ...(f.min || f.max ? [{ key: 'p', text: f.min && f.max ? `${money(+f.min)} a ${money(+f.max)}` : f.min ? `a partir de ${money(+f.min)}` : `até ${money(+f.max)}`, patch: { min: '', max: '' } }] : []),
    ...(f.multi ? [{ key: 'm', text: 'Em 2 ou mais lojas', patch: { multi: false } }] : []),
  ];
  const facets = listing.facets, steps = facets.price?.steps || [], edges: (number | null)[] = [null, ...steps, null];
  const ranges = steps.length ? edges.slice(0, -1).map((from, i) => [from, edges[i + 1]] as const) : [];
  const matching = facets.brands.filter(b => b.value.toLocaleLowerCase('pt-BR').includes(brandSearch.toLocaleLowerCase('pt-BR')));
  const brands = allBrands || brandSearch ? matching : [...matching.filter(b => f.brands.includes(b.value)), ...matching.filter(b => !f.brands.includes(b.value))].slice(0, 8);

  const filters = <div className="filters">
    <section><h2>Categoria</h2><div className="f-links">{fixedCategory && <a href={'/' + fixedCategory} aria-current="page">{label(fixedCategory)}</a>}{fixedCategory || !fixedBrand ? <>{(fixedCategory ? categories.map(c => ({ value: c.id, count: 0 })).filter(c => c.value !== fixedCategory) : facets.categories).map(c => <a key={c.value} href={'/' + c.value}>{label(c.value)}{c.count > 0 && <small>{c.count}</small>}</a>)}</> : facets.categories.slice(0, 12).map(c => <button type="button" key={c.value} aria-pressed={f.category === c.value} onClick={() => change({ category: f.category === c.value ? '' : c.value })}>{label(c.value)}<small>{c.count}</small></button>)}{fixedCategory && <a href="/catalogo">Ver todas</a>}</div></section>
    {facets.stores.length > 0 && <section><h2>Loja</h2>{facets.stores.slice(0, 10).map(s => <Checkbox key={s.value} checked={f.stores.includes(s.value)} onChange={() => change({ stores: toggle(f.stores, s.value) })}><span className="f-opt"><StoreMark store={s.value} height={16} />{s.value}<small>{s.count}</small></span></Checkbox>)}<label className="f-switch"><Switch checked={f.multi} onChange={multi => change({ multi })} size="small" />Só em 2 ou mais lojas</label></section>}
    <section><h2>Preço</h2><div className="f-ranges">{ranges.map(([from, to]) => { const on = String(from ?? '') === f.min && String(to ?? '') === f.max; return <button type="button" key={`${from}-${to}`} aria-pressed={on} onClick={() => change(on ? { min: '', max: '' } : { min: from == null ? '' : String(from), max: to == null ? '' : String(to) })}>{from == null ? `Até ${money(to!)}` : to == null ? `Acima de ${money(from)}` : `${money(from)} a ${money(to)}`}</button>; })}</div>
      <div className="f-price"><Input type="number" inputMode="numeric" min={0} placeholder="Mínimo" aria-label="Preço mínimo" value={f.min} onChange={e => change({ min: e.target.value }, 600)} /><Input type="number" inputMode="numeric" min={0} placeholder="Máximo" aria-label="Preço máximo" value={f.max} onChange={e => change({ max: e.target.value }, 600)} /></div></section>
    {!fixedBrand && facets.brands.length > 0 && <section><h2>Marca</h2>{facets.brands.length > 8 && <Input type="search" placeholder="Buscar marca" aria-label="Buscar marca" value={brandSearch} onChange={e => setBrandSearch(e.target.value)} />}<div className={'f-brands' + (allBrands || brandSearch ? ' is-scroll' : '')}>{brands.map(b => <Checkbox key={b.value} checked={f.brands.includes(b.value)} onChange={() => change({ brands: toggle(f.brands, b.value) })}><span className="f-opt">{b.value}<small>{b.count}</small></span></Checkbox>)}</div>{!brandSearch && facets.brands.length > 8 && <button type="button" className="f-more" onClick={() => setAllBrands(!allBrands)}>{allBrands ? 'Mostrar menos' : `Ver todas (${facets.brands.length})`}</button>}</section>}
  </div>;

  return <Ui><main id="conteudo" className="wrap page" data-page-type={f.q.trim() ? 'search' : undefined}>
    <Crumbs items={[{ label: 'Início', href: '/' }, ...(fixedCategory || fixedBrand ? [{ label: 'Catálogo', href: '/catalogo' }, { label: fixedBrand || label(fixedCategory) }] : [{ label: 'Catálogo' }])]} />
    <header className="page-head"><h1>{heading}</h1><p>Preços da Amazon, do Mercado Livre e da Shopee com a ficha técnica de cada modelo.</p></header>
    <div className="catalog">
      <aside className="cat-side" aria-label="Filtros">{filters}</aside>
      <section className="cat-main" aria-busy={loading}>
        <div className="toolbar"><Input className="t-search" type="search" allowClear prefix={<Icon name="search" size={18} />} placeholder={fixedCategory ? `Buscar em ${label(fixedCategory).toLocaleLowerCase('pt-BR')}` : 'Buscar produto ou marca'} aria-label="Buscar nos resultados" value={f.q} onChange={e => change({ q: e.target.value }, 300)} />
          <Button className="t-filter" onClick={() => { setUsed(true); setSheet(true); }}><Icon name="menu" size={17} />Filtros{chips.length > 0 && <b className="count">{chips.length}</b>}</Button>
          <Select className="t-sort" aria-label="Ordenar por" value={f.sort} options={sorts} onChange={sort => change({ sort })} popupMatchSelectWidth={false} /></div>
        <div className="summary"><p role="status"><strong>{integer(listing.total)}</strong> {listing.total === 1 ? 'produto' : 'produtos'}{loading && ', atualizando…'}</p>{chips.map(chip => <Tag key={chip.key} closable closeIcon={<span role="img" aria-label={'Remover filtro ' + chip.text}><Icon name="close" size={13} /></span>} onClose={e => { e.preventDefault(); change(chip.patch); }}>{chip.text}</Tag>)}{chips.length > 0 && <button type="button" className="f-more" onClick={clearAll}>Limpar filtros</button>}</div>
        {error && <p className="notice" role="alert">{error} <button type="button" className="f-more" onClick={() => void load(f)}>Tentar de novo</button></p>}
        {products.length ? <div className={'grid is-catalog' + (loading ? ' is-loading' : '')}>{products.map((card, i) => <ProductCard key={card.id} card={card} products={products} eager={i < 4} />)}</div>
          : !loading && <div className="empty"><Icon name="search" size={30} /><h2>Nenhum produto encontrado</h2><p>Tente outro nome ou remova algum filtro.</p>{chips.length > 0 && <Button type="primary" onClick={clearAll}>Limpar filtros</Button>}</div>}
        {listing.page < listing.pages && <div className="more"><Button size="large" loading={loading} onClick={() => void load(f, true)}>Mostrar mais ({integer(listing.total - products.length)} restantes)</Button></div>}
        {pagination.length > 0 && !chips.length && f.sort === 'relevance' && <nav className="pages" aria-label="Páginas da categoria">{pagination.map(item => <a key={item.label} href={item.href} aria-current={item.current ? 'page' : undefined}>{item.label}</a>)}</nav>}
      </section>
    </div>
    {editorial && <section className="prose block"><h2>{editorial.heading}</h2>{editorial.paragraphs.map((p, i) => <p key={i}>{p}</p>)}{!!editorial.pairs?.length && <><h2>Comparações mais vistas</h2><ul>{editorial.pairs.map(pair => <li key={pair.href}><a href={pair.href}>{pair.label}</a></li>)}</ul></>}{!!editorial.faq?.length && <><h2>Perguntas frequentes</h2>{editorial.faq.map(item => <div key={item.question}><h3>{item.question}</h3><p>{item.answer}</p></div>)}</>}<p><a href="/comparar">Escolher dois produtos para comparar</a> ou <a href="/comunidade">ver comparações de produtos</a>.</p></section>}
    {used && <Suspense fallback={null}><Drawer open={sheet} onClose={() => setSheet(false)} placement="right" size={360} title="Filtros" className="filter-drawer" footer={<div className="sheet-foot"><Button onClick={clearAll}>Limpar</Button><Button type="primary" onClick={() => setSheet(false)}>Ver {integer(listing.total)} produtos</Button></div>}>{filters}</Drawer></Suspense>}
  </main></Ui>;
}
