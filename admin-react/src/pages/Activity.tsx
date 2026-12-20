import { Button, Table, Tag } from 'antd';
import { api, can, productUrl, useLoad, when } from '../core';
import { A, Loadable, PageHead, Panel } from '../ui';

const labels: Record<string, [string, string?]> = {
  'product.create': ['Produto cadastrado', 'success'], 'product.update': ['Produto alterado', 'blue'], 'product.import': ['Produto importado', 'cyan'], 'product.delete': ['Produto excluído', 'error'],
  'product.status': ['Publicação alterada', 'blue'], 'product.price': ['Preço atualizado', 'blue'], 'product.merge': ['Fichas unidas', 'purple'], 'offer.unavailable': ['Oferta indisponível', 'warning'], 'offer.unavailable-cleanup': ['Ofertas antigas removidas', 'warning'],
  'brands.create': ['Marca cadastrada', 'success'], 'stores.create': ['Loja cadastrada', 'success'], 'category-created': ['Categoria cadastrada', 'success'], 'categories-home-updated': ['Home atualizada', 'blue'],
  'blog.update': ['Artigo salvo', 'blue'], 'blog.cover.generate': ['Capa gerada', 'cyan'], 'story.update': ['Web Story salvo', 'blue'], 'seo.update': ['SEO alterado', 'blue'], 'image.upload': ['Imagem enviada', 'cyan'], 'users.access': ['Acesso alterado', 'purple'],
};
export default function Activity() {
  const state = useLoad(async () => (await api('dashboard')).audit as { id: string; action: string; name: string; productId: string; email: string; at: string }[]);
  return <>
    <PageHead title="Atividade" text="As 20 alterações mais recentes feitas no painel e pela extensão."><Button loading={state.loading} onClick={state.reload}>Atualizar</Button></PageHead>
    <Panel><Loadable state={state} empty="Nenhuma alteração registrada."><Table rowKey="id" size="middle" dataSource={state.data} pagination={false} scroll={{ x: 760 }} columns={[
      { title: 'Ação', render: (_, row) => <Tag color={labels[row.action]?.[1]}>{labels[row.action]?.[0] || row.action}</Tag> },
      { title: 'Item', render: (_, row) => <div className="wrap">{row.productId && can('products.view') && !row.action.endsWith('.delete') ? <A href={productUrl(row.productId)}>{row.name || row.productId}</A> : row.name || '—'}</div> },
      { title: 'Quem', dataIndex: 'email' }, { title: 'Quando', dataIndex: 'at', render: when }]} /></Loadable></Panel>
  </>;
}
