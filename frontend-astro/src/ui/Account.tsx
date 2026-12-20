import { useEffect, useState } from 'react';
import Button from 'antd/es/button';
import Skeleton from 'antd/es/skeleton';
import Tabs from 'antd/es/tabs';
import Ui from './Ui';
import Icon from './Icon';
import { LibraryButton } from './parts';
import { money } from './format';
import { comparisonPath, initSession, library, libraryReady, login, logout, notice, session, type LibraryEntry, type LibraryKind } from './store';
import { useStore } from './mini-store';

type Item = { id: string; slug: string; name: string; imageUrl: string | null; price: number | null };
const kinds: [LibraryKind, string][] = [['savedComparisons', 'Comparações salvas'], ['likedProducts', 'Produtos favoritos'], ['likedComparisons', 'Comparações favoritas']];
export default function Account({ tab }: { tab: LibraryKind }) {
  const account = useStore(session), items = useStore(library), ready = useStore(libraryReady);
  const [active, setActive] = useState<string>(tab), [products, setProducts] = useState<Record<string, Item | null>>({}), [busy, setBusy] = useState(false);
  useEffect(initSession, []);
  // Only the saved products are fetched, never the whole catalog.
  const wanted = [...new Set(kinds.flatMap(([kind]) => items[kind].flatMap(entry => entry.productIds)))].filter(id => !(id in products)), key = wanted.join(',');
  useEffect(() => {
    if (!key) return;
    const ids = key.split(',').slice(0, 60);
    fetch('/api/catalog/search?ids=' + encodeURIComponent(ids.join(','))).then(r => r.ok ? r.json() : Promise.reject()).then(data => setProducts(old => ({ ...old, ...Object.fromEntries(ids.map(id => [id, data.products.find((p: Item) => p.id === id || p.slug === id) ?? null])) }))).catch(() => notice.set('Não foi possível carregar os produtos.'));
  }, [key]);
  if (account.loading) return <Ui><div role="status" aria-busy="true"><span className="sr">Carregando sua conta…</span><Skeleton active paragraph={{ rows: 5 }} /></div></Ui>;
  if (!account.user) return <Ui><section className="empty"><Icon name="heart" size={34} /><h1>Guarde seus favoritos e volte quando quiser</h1><p>Entre com Google para salvar comparações e marcar os produtos de que você gosta.</p><Button type="primary" size="large" loading={busy} onClick={async () => { setBusy(true); try { await login(); } catch { notice.set('Não foi possível entrar. Permita a janela de login e tente novamente.'); } finally { setBusy(false); } }}>Entrar com Google</Button></section></Ui>;
  const entry = (kind: LibraryKind, item: LibraryEntry) => <article key={item.id} className="saved"><div>{item.productIds.map(id => { const p = products[id]; return <div key={id}>{p?.imageUrl && <img src={p.imageUrl} alt="" width="90" height="80" loading="lazy" />}<span>{p ? <a href={'/produto/' + p.slug}>{p.name}</a> : p === null ? 'Este produto não está mais disponível.' : 'Carregando…'}{p?.price != null && <b>{money(p.price)}</b>}</span></div>; })}</div><footer>{kind !== 'likedProducts' && <Button type="primary" href={comparisonPath(item.productIds)}>Abrir comparação</Button>}<LibraryButton kind={kind} ids={item.productIds} /></footer></article>;
  return <Ui><header className="page-head is-row"><div><h1>Olá, {account.user.displayName?.split(' ')[0] || 'boas-vindas'}</h1><p>Suas comparações e seus favoritos ficam guardados aqui.</p></div><Button onClick={() => logout().catch(() => notice.set('Não foi possível sair da conta.'))}>Sair da conta</Button></header>
    {account.error ? <p className="notice" role="alert">{account.error}</p> : <Tabs activeKey={active} onChange={setActive} items={kinds.map(([kind, name]) => ({ key: kind, label: `${name} (${items[kind].length})`, children: !ready ? <Skeleton active /> : items[kind].length ? <div className="saved-grid">{items[kind].map(item => entry(kind, item))}</div> : <div className="empty"><h2>Nada por aqui ainda</h2><p>Explore o catálogo e guarde o que interessar.</p><Button type="primary" href="/catalogo">Explorar produtos</Button></div> }))} />}</Ui>;
}
