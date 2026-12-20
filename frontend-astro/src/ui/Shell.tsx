import { lazy, Suspense, useEffect, useState } from 'react';
import Button from 'antd/es/button';
import Icon from './Icon';
import Ui from './Ui';
import { comparisonPath, initSession, login, notice, selection, session } from './store';
import { useStore } from './mini-store';
import { categoryIcon } from './format';

const Drawer = lazy(() => import('antd/es/drawer'));
export const mainCategories: [string, string][] = [['Geladeiras', 'geladeiras'], ['Fogões', 'fogoes'], ['Máquinas de lavar', 'maquinas-de-lavar'], ['Ar-condicionado', 'ar-condicionado'], ['Micro-ondas', 'micro-ondas'], ['TVs', 'televisoes'], ['Celulares', 'celulares'], ['Notebooks', 'notebooks'], ['Fones', 'fones-de-ouvido'], ['Cafeteiras', 'cafeteiras']];
const discover: [string, string, string][] = [['Comparar produtos', '/comparar', 'compare'], ['Mais comparados', '/comunidade', 'chart'], ['50 mais acessados', '/mais-acessados', 'sparkles'], ['Guias de compra', '/blog', 'bag'], ['Marcas', '/marcas', 'tag'], ['Grupo de ofertas no WhatsApp', '/grupo', 'phone']];

function Account() {
  const account = useStore(session);
  const [busy, setBusy] = useState(false);
  useEffect(initSession, []);
  if (account.user) return <a className="h-action" href="/minha-conta"><span className="h-avatar">{account.user.photoURL ? <img src={account.user.photoURL} alt="" width="28" height="28" referrerPolicy="no-referrer" /> : account.user.displayName?.slice(0, 1) || 'C'}</span><span className="h-label">{account.user.displayName?.split(' ')[0] || 'Minha conta'}</span></a>;
  async function enter() { setBusy(true); try { await login(); } catch { notice.set('Não foi possível entrar. Permita a janela de login e tente novamente.'); } finally { setBusy(false); } }
  return <button type="button" className="h-action" onClick={enter} disabled={busy} aria-label="Entrar com Google"><Icon name="user" size={21} /><span className="h-label">{busy ? 'Entrando…' : 'Entrar'}</span></button>;
}

export function Header({ path = '/', query = '' }: { path?: string; query?: string }) {
  const [open, setOpen] = useState(false), [used, setUsed] = useState(false);
  const picked = useStore(selection).length;
  const current = (href: string) => path === href || path.startsWith(href + '/') ? 'page' as const : undefined;
  return <Ui><header id="topo" className="site-header">
    <div className="wrap h-main">
      <button type="button" className="h-menu" aria-label="Abrir menu" aria-expanded={open} onClick={() => { setUsed(true); setOpen(true); }}><Icon name="menu" size={24} /></button>
      <a href="/" className="h-logo" aria-label="Comparacel, início"><img src="/brand/comparacel-horizontal-claro.svg" width="437" height="128" alt="Comparacel" /></a>
      <form action="/catalogo" className="h-search" role="search"><Icon name="search" size={19} /><input type="search" name="q" defaultValue={query} placeholder="Qual produto você quer comparar?" aria-label="Busque produtos, marcas ou modelos" maxLength={200} required /><Button htmlType="submit" className="lime">Buscar</Button></form>
      <div className="h-actions"><a className="h-action" href="/comparar"><span className="h-badge-wrap"><Icon name="compare" size={21} />{picked > 0 && <b className="h-badge">{picked}</b>}</span><span className="h-label">Comparar</span></a><Account /></div>
    </div>
    <div className="h-band"><nav className="wrap h-nav" aria-label="Categorias">{mainCategories.map(([name, slug]) => <a key={slug} href={'/' + slug} aria-current={current('/' + slug)}>{name}</a>)}<a className="h-all" href="/catalogo" aria-current={current('/catalogo')}>Ver tudo</a></nav></div>
    {used && <Suspense fallback={null}><Drawer open={open} onClose={() => setOpen(false)} placement="left" size={320} title="Menu" className="menu-drawer">
      <nav aria-label="Menu"><h2>Categorias</h2>{mainCategories.map(([name, slug]) => <a key={slug} href={'/' + slug}><Icon name={categoryIcon(slug)} size={19} />{name}</a>)}<a href="/catalogo"><Icon name="more" size={19} />Todas as categorias</a><h2>Descobrir</h2>{discover.map(([name, href, icon]) => <a key={href} href={href}><Icon name={icon} size={19} />{name}</a>)}<a href="/minha-conta?aba=favoritos"><Icon name="heart" size={19} />Meus favoritos</a></nav>
    </Drawer></Suspense>}
  </header></Ui>;
}

/** Selected products and short notices, above the content on every page. */
export function Dock() {
  const ids = useStore(selection), message = useStore(notice);
  useEffect(initSession, []);
  useEffect(() => { if (!message) return; const timer = setTimeout(() => notice.set(''), 6000); return () => clearTimeout(timer); }, [message]);
  return <Ui>
    <div className="toast-zone" role="status">{message && <div className="toast"><span>{message}</span><button type="button" aria-label="Fechar aviso" onClick={() => notice.set('')}><Icon name="close" size={16} /></button></div>}</div>
    {ids.length > 0 && <aside className="dock" data-comparison-dock="" aria-label="Produtos selecionados"><span className="dock-count">{ids.length}<small>/2</small></span><p>{ids.length === 2 ? 'Pronto para comparar' : 'Escolha mais um produto da mesma categoria'}</p><Button type="text" className="dock-clear" onClick={() => selection.set([])}>Limpar</Button>{ids.length === 2 && <Button className="lime" href={comparisonPath(ids)} data-dock-link="">Comparar</Button>}</aside>}
  </Ui>;
}

const social: [string, string, string][] = [
  ['Facebook', 'https://www.facebook.com/comparaceloficial', 'M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14C17.17 2.1 15.94 2 14.64 2 11.93 2 10 3.66 10 6.7v2.8H7v4h3V22h4v-8.5Z'],
  ['Instagram', 'https://www.instagram.com/comparaceloficial', 'M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H8Zm4 2.8a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4Zm0 2a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Zm4.7-3.6a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z'],
  ['TikTok', 'https://www.tiktok.com/@comparacel', 'M16 8.25v7.25a6.5 6.5 0 1 1-5-6.33v3.17a3.5 3.5 0 1 0 2 3.16V2h3a5 5 0 0 0 5 5v3a7.97 7.97 0 0 1-5-1.75Z'],
];
const footer: [string, [string, string][]][] = [
  ['Categorias', [['Geladeiras', '/geladeiras'], ['Fogões', '/fogoes'], ['Máquinas de lavar', '/maquinas-de-lavar'], ['Ar-condicionado', '/ar-condicionado'], ['Televisões', '/televisoes'], ['Celulares', '/celulares'], ['Notebooks', '/notebooks'], ['Todos os produtos', '/catalogo']]],
  ['Descobrir', [['Grupo no WhatsApp', '/grupo'], ['Comparar produtos', '/comparar'], ['Mais comparados', '/comunidade'], ['50 mais acessados', '/mais-acessados'], ['Marcas', '/marcas'], ['Guias de compra', '/blog'], ['Web Stories', '/stories'], ['Meus favoritos', '/minha-conta?aba=favoritos']]],
  ['Institucional', [['Sobre o Comparacel', '/sobre'], ['Transparência e afiliados', '/transparencia'], ['Política de privacidade', '/politica-de-privacidade'], ['Política de cookies', '/politica-de-cookies'], ['Termos de uso', '/termos-de-uso'], ['Contato', '/contato']]],
];
export function Footer() {
  return <footer className="site-footer"><div className="wrap f-main">
    <div className="f-brand"><a href="/" aria-label="Comparacel, início"><img src="/brand/comparacel-horizontal-escuro.svg" alt="Comparacel" width="205" height="60" loading="lazy" /></a><p>Preços da Amazon, do Mercado Livre e da Shopee com a ficha técnica ao lado. Você compara aqui e compra direto na loja.</p>
      <ul className="f-social" aria-label="Comparacel nas redes sociais">{social.map(([name, href, path]) => <li key={name}><a href={href} target="_blank" rel="noopener me" aria-label={`${name} (abre em nova aba)`}><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d={path} /></svg></a></li>)}</ul></div>
    {footer.map(([title, links]) => <nav key={title} aria-label={title}><h2>{title}</h2><ul>{links.map(([name, href]) => <li key={href}><a href={href}>{name}</a></li>)}</ul></nav>)}
  </div><div className="wrap f-bottom"><p>© {new Date().getFullYear()} Comparacel.com.br</p><p>Podemos receber comissão pelos links das lojas. Preços e disponibilidade podem mudar.</p><div className="f-stores">{['Amazon', 'Mercado Livre', 'Shopee'].map(store => <a key={store} href={'/catalogo?loja=' + encodeURIComponent(store)} aria-label={'Ver ofertas: ' + store}><img src={`/brand/stores/${store.toLowerCase().replace(' ', '')}.svg`} alt="" width="64" height="22" loading="lazy" /></a>)}</div></div></footer>;
}
