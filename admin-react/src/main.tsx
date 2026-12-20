import {
  AppstoreOutlined, BarChartOutlined, BranchesOutlined, DashboardOutlined, FileTextOutlined, HistoryOutlined, ImportOutlined, LogoutOutlined,
  MenuOutlined, MobileOutlined, ProductOutlined, SearchOutlined, ShopOutlined, TagOutlined, TagsOutlined, TeamOutlined, UserOutlined, ExportOutlined, ApiOutlined,
} from '@ant-design/icons';
import { Alert, App as AntApp, Button, ConfigProvider, Drawer, Dropdown, Menu, Skeleton } from 'antd';
import ptBR from 'antd/locale/pt_BR';
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { boot, can, go, navigation, notify, type Boot, type PageData } from './core';
import { A } from './ui';

type Page = ComponentType<{ page: PageData }>;
const pages: Record<string, ReturnType<typeof lazy<Page>>> = {
  dashboard: lazy(() => import('./pages/Dashboard')),
  products: lazy(() => import('./pages/Products')),
  product: lazy(() => import('./pages/ProductEditor')),
  precos: lazy(() => import('./pages/Prices')),
  blog: lazy(() => import('./pages/Blog')),
  'blog-editor': lazy(() => import('./pages/BlogEditor')),
  stories: lazy(() => import('./pages/Stories')),
  'stories-editor': lazy(() => import('./pages/StoryEditor')),
  seo: lazy(() => import('./pages/Seo')),
  extensao: lazy(() => import('./pages/Extension')),
  importar: lazy(() => import('./pages/Import')),
  integracoes: lazy(() => import('./pages/Similar')),
  categorias: lazy(() => import('./pages/Categories')),
  marcas: lazy(() => import('./pages/References')),
  lojas: lazy(() => import('./pages/References')),
  atividade: lazy(() => import('./pages/Activity')),
  usuarios: lazy(() => import('./pages/Users')),
};

const groups: [string, [string, ReactNode][]][] = [
  ['Catálogo', [['products', <ProductOutlined />], ['precos', <TagOutlined />], ['integracoes', <BranchesOutlined />], ['importar', <ImportOutlined />], ['extensao', <ApiOutlined />]]],
  ['Conteúdo', [['blog', <FileTextOutlined />], ['stories', <MobileOutlined />], ['seo', <BarChartOutlined />]]],
  ['Organização', [['categorias', <AppstoreOutlined />], ['marcas', <TagsOutlined />], ['lojas', <ShopOutlined />]]],
  ['Administração', [['atividade', <HistoryOutlined />], ['usuarios', <TeamOutlined />]]],
];
const pathOf = (id: string) => id === 'dashboard' ? '/painel' : id === 'products' ? '/painel/produtos' : `/painel/${id}`;

function Navigation({ state, onGo }: { state: Boot; onGo?: () => void }) {
  const titles = new Map(state.nav.map(item => [item.id, item.title]));
  if (can('products.view')) titles.set('products', 'Produtos');
  const item = (id: string, icon: ReactNode, label: string) => ({ key: id, icon, label: <A href={pathOf(id)} onClick={onGo}>{label}</A> });
  return <nav aria-label="Menu administrativo"><Menu mode="inline" theme="dark" selectedKeys={[state.page.module]} items={[
    item('dashboard', <DashboardOutlined />, 'Visão geral'),
    ...groups.flatMap(([label, items]) => {
      const children = items.filter(([id]) => titles.has(id)).map(([id, icon]) => item(id, icon, titles.get(id)!));
      return children.length ? [{ key: label, type: 'group' as const, label, children }] : [];
    }),
  ]} /></nav>;
}
function logout() {
  const form = document.createElement('form');
  form.method = 'post'; form.action = '/painel/sair';
  const token = document.createElement('input');
  token.type = 'hidden'; token.name = '_token'; token.value = document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content;
  form.append(token); document.body.append(form); form.submit();
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <Alert type="error" showIcon title="Esta tela não abriu" description="Recarregue a página. Se continuar, avise o responsável pelo sistema." action={<Button onClick={() => location.reload()}>Recarregar</Button>} /> : this.props.children;
  }
}

function Shell() {
  const [state, setState] = useState({ boot, key: 0 }), [loading, setLoading] = useState(false), [menu, setMenu] = useState(false);
  const { message, modal } = AntApp.useApp();
  useEffect(() => {
    navigation.show = next => setState(old => ({ boot: next, key: old.key + 1 }));
    navigation.loading = setLoading;
    notify.ok = text => { void message.success(text, 5); };
    notify.error = text => { void message.error(text, 9); };
    notify.confirm = ({ title, content, ok, danger }) => new Promise(resolve => modal.confirm({ title, content, okText: ok, cancelText: 'Cancelar', okButtonProps: { danger }, onOk: () => resolve(true), onCancel: () => resolve(false) }));
  }, [message, modal]);
  const { page } = state.boot, View = pages[page.view];
  const logo = <A className="logo" href="/painel"><img src="/painel/assets/logo-escuro.svg" alt="ComparaCel — painel" width={158} height={46} /></A>;
  return <div className="admin" aria-busy={loading}>
    {loading && <div className="loading-bar" />}
    <a className="skip" href="#conteudo">Ir para o conteúdo</a>
    <aside className="side">{logo}<Navigation state={state.boot} /></aside>
    <Drawer className="side-drawer" open={menu} onClose={() => setMenu(false)} placement="left" size={280} title={logo} styles={{ body: { padding: '0 0 20px' } }}><Navigation state={state.boot} onGo={() => setMenu(false)} /></Drawer>
    <div className="main">
      <header className="top">
        <Button className="menu-button" icon={<MenuOutlined />} aria-label="Abrir menu" onClick={() => setMenu(true)} />
        {can('products.view') && <form role="search" className="top-search" onSubmit={event => { event.preventDefault(); const input = new FormData(event.currentTarget).get('q'); void go(`/painel/produtos?q=${encodeURIComponent(String(input || '').slice(0, 200))}`); }}>
          <SearchOutlined /><input name="q" type="search" aria-label="Buscar no catálogo" placeholder="Buscar produto no catálogo" maxLength={200} /></form>}
        <div className="top-end">
          <Button type="text" href={state.boot.site} target="_blank" rel="noopener" icon={<ExportOutlined />}><span className="wide">Ver o site</span></Button>
          <Dropdown trigger={['click']} menu={{ items: [
            { key: 'who', disabled: true, label: <span className="who"><strong>{state.boot.name}</strong><small>{state.boot.email}</small></span> },
            { type: 'divider' }, { key: 'out', icon: <LogoutOutlined />, label: 'Sair', onClick: logout }] }}>
            <Button icon={<UserOutlined />} aria-label="Minha conta"><span className="wide">{state.boot.name?.split(' ')[0] || 'Conta'}</span></Button>
          </Dropdown>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1}>
        {page.status && <Alert className="status" type="success" showIcon closable title={page.status} />}
        <Boundary key={state.key}><Suspense fallback={<Skeleton active paragraph={{ rows: 8 }} />}>{View ? <View page={page} /> : null}</Suspense></Boundary>
      </main>
    </div>
  </div>;
}

createRoot(document.getElementById('admin')!).render(<ConfigProvider locale={ptBR} theme={{
  token: {
    // Brand guide 2026-12; #1f6be0 is Azul Vibrante one step darker, so white text on it reaches AA contrast.
    colorPrimary: '#1f6be0', colorInfo: '#1f6be0', colorLink: '#1f6be0', colorLinkHover: '#173b67', colorSuccess: '#0c7d57', colorWarning: '#a35b00', colorError: '#b3261e',
    colorSuccessBg: '#e6f7f0', colorSuccessBorder: '#a9dfc8', colorWarningBg: '#fdf3e1', colorWarningBorder: '#f0d3a0', colorErrorBg: '#fdeceb', colorErrorBorder: '#f3c1bd', colorInfoBg: '#e8f0fd', colorInfoBorder: '#b9d2f8',
    colorTextBase: '#202938', colorTextSecondary: '#414c5e', colorTextTertiary: '#586274', colorTextPlaceholder: '#6a7588', colorBgLayout: '#f3f6fb', colorBorder: '#c9d4e4', colorBorderSecondary: '#dfe6f0',
    fontFamily: "Inter, system-ui, sans-serif", fontSize: 14, controlHeight: 38, controlHeightSM: 30, borderRadius: 10, borderRadiusLG: 16, borderRadiusSM: 7,
  },
  components: {
    Button: { fontWeight: 600, primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none' },
    Table: { headerBg: '#f7f9fc', headerColor: '#414c5e', cellPaddingBlock: 12 },
    Menu: { darkItemBg: 'transparent', darkSubMenuItemBg: 'transparent', darkItemColor: '#c3cfe0', darkItemSelectedBg: '#1f6be0', darkGroupTitleColor: '#8fa1ba', itemHeight: 38, itemMarginBlock: 2 },
    Segmented: { itemSelectedBg: '#173b67', itemSelectedColor: '#ffffff', trackBg: '#e3eaf4' },
  },
}}><AntApp><Shell /></AntApp></ConfigProvider>);
