import { AppstoreOutlined, BarChartOutlined, BranchesOutlined, CheckCircleOutlined, EyeOutlined, FileTextOutlined, ImportOutlined, RightOutlined, TagOutlined, TeamOutlined } from '@ant-design/icons';
import { Empty, Progress, Table } from 'antd';
import { can, number, productUrl, type PageData } from '../core';
import { A, GoButton, Live, PageHead, Panel, Stat, Thumb } from '../ui';

export default function Dashboard({ page }: { page: PageData }) {
  const stats = page.stats!;
  const health: [string, number, string?][] = [['Ofertas cadastradas', stats.offers], ['Fora da vitrine', stats.draft, '/painel/produtos?status=draft'], ['Produtos sem imagem', stats.noImage], ['Produtos sem preço', stats.noPrice]];
  const tools = [
    ['products.view', '/painel/precos', <TagOutlined />, 'Conferir preços', 'Veja as ofertas há mais tempo sem conferência.'],
    ['products.edit', '/painel/produtos?fichas=8', <AppstoreOutlined />, 'Completar fichas', 'Produtos com até 8 especificações.'],
    ['products.view', '/painel/integracoes', <BranchesOutlined />, 'Revisar duplicados', 'Una fichas do mesmo produto.'],
    ['blog.manage', '/painel/blog/novo', <FileTextOutlined />, 'Escrever artigo', 'Comece pela pauta ou com ajuda da IA.'],
    ['seo.manage', '/painel/seo', <BarChartOutlined />, 'SEO e desempenho', 'Acompanhe a presença nas buscas.'],
    ['import.manage', '/painel/importar', <ImportOutlined />, 'Importar produtos', 'Cole links da Amazon e do Mercado Livre.'],
  ] as const;
  return <>
    <PageHead title="Visão geral" text="Seu público, os produtos e a saúde do catálogo.">{can('products.view') && <GoButton type="primary" href="/painel/produtos">Gerenciar produtos</GoButton>}</PageHead>
    <div className="stats">
      <Stat icon={<AppstoreOutlined />} label="Produtos cadastrados" value={number(stats.total)} hint="Em todo o catálogo" />
      <Stat icon={<CheckCircleOutlined />} label="Produtos publicados" value={number(stats.active)} hint="Disponíveis na vitrine" />
      <Stat icon={<EyeOutlined />} label="Visitas aos produtos" value={number(stats.productViews)} hint="Visualizações acumuladas" />
      {stats.users != null && <Stat icon={<TeamOutlined />} label="Usuários cadastrados" value={number(stats.users)} hint="Contas registradas no site" />}
    </div>
    <div className="split">
      <Panel title="Produtos mais visitados" text="Os 10 produtos com mais visualizações registradas até hoje.">
        {stats.ranking?.length ? <Table size="small" pagination={false} rowKey="id" dataSource={stats.ranking} scroll={{ x: 480 }} columns={[
          { title: 'Produto', render: (_, row: any, index) => <span className="product-cell"><b className="rank">{index + 1}</b><Thumb src={row.image} /><span><A href={productUrl(row.id)}>{row.name}</A>{!row.active && <Live active={false} />}</span></span> },
          { title: 'Visitas', align: 'right', width: 150, render: (_, row: any) => <span className="visits"><strong>{number(row.views)}</strong><Progress percent={Math.round(row.views / stats.maxViews * 100)} showInfo={false} status="normal" strokeColor="#2878f0" size="small" aria-label={`${row.views} visitas`} /></span> },
        ]} /> : <Empty description="As primeiras visitas vão aparecer aqui." />}
      </Panel>
      <div className="stack">
        <Panel title="Saúde do catálogo">
          <div className="share"><Progress type="circle" size={84} percent={stats.total ? Math.round(stats.active / stats.total * 100) : 0} strokeColor="#12b981" /><p><strong>do catálogo está publicado</strong><br />{number(stats.active)} de {number(stats.total)} produtos</p></div>
          <dl className="facts">{health.map(([label, value, href]) => <div key={label}><dt>{href && can('products.view') ? <A href={href}>{label} <RightOutlined /></A> : label}</dt><dd>{number(value)}</dd></div>)}</dl>
        </Panel>
        <Panel title="Público e comparações">
          <dl className="facts"><div><dt>Visitas às comparações</dt><dd>{number(stats.comparisonViews)}</dd></div>{stats.enabledUsers != null && <div><dt>Contas habilitadas</dt><dd>{number(stats.enabledUsers)}</dd></div>}</dl>
          <p className="muted">Visitas são visualizações acumuladas, não visitantes únicos. Contas habilitadas são usuários com acesso permitido, não pessoas online.</p>
        </Panel>
      </div>
    </div>
    <h2 className="section-title">Atalhos</h2>
    <div className="shortcuts">{tools.filter(([permission]) => can(permission)).map(([, href, icon, title, text]) => <A key={href} href={href}><span>{icon}</span><strong>{title}</strong><small>{text}</small></A>)}</div>
  </>;
}
