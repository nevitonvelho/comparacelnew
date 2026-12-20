import { EditOutlined, EllipsisOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Dropdown, Empty, Input, Pagination, Segmented, Select, Tag } from 'antd';
import { useState } from 'react';
import { defaultBlogCover } from '../../../lib/blog-covers';
import { api, boot, go, plain, useLoad, when } from '../core';
import { A, GoButton, Loadable, PageHead, Panel, Thumb } from '../ui';

export type Post = {
  slug: string; title: string; description: string; introduction: string; introductionBlocks?: any[]; category: string; author: string; authorBio: string;
  sections: { heading: string; body: string; productId?: string; blocks?: any[] }[]; productIds: string[]; sources: { label: string; url: string }[];
  coverUrl: string; coverAlt: string; coverProductId?: string; status: 'draft' | 'published' | 'scheduled'; reviewed: boolean; publishAt: string; updatedAt?: string; createdAt?: string; revision: number;
};
export const statuses = { draft: ['Rascunho', 'default'], published: ['Publicado', 'success'], scheduled: ['Agendado', 'warning'] } as const;
export const isPublic = (post: Post) => post.status !== 'draft' && post.reviewed && Date.parse(post.publishAt) <= Date.now();
const size = 10, date = (post: Post) => Date.parse(post.publishAt || post.updatedAt || post.createdAt || '') || 0;

export default function Blog() {
  const state = useLoad(async () => (await api('blog')).posts as Post[]), posts = state.data || [];
  const [term, setTerm] = useState(''), [status, setStatus] = useState('all'), [sort, setSort] = useState('recent'), [page, setPage] = useState(1);
  const rows = posts.filter(post => (status === 'all' || post.status === status) && plain(`${post.title} ${post.slug} ${post.category}`).includes(plain(term.trim())))
    .sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'pt-BR') : sort === 'oldest' ? date(a) - date(b) : date(b) - date(a));
  const count = (value: string) => posts.filter(post => post.status === value).length, edit = (post: Post) => `/painel/blog/${encodeURIComponent(post.slug)}/editar`;
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / size)));
  return <>
    <PageHead title="Blog" text="Organize seus artigos, acompanhe as publicações e revise os próximos conteúdos."><Button loading={state.loading && !!state.data} onClick={state.reload}>Recarregar</Button><GoButton type="primary" icon={<PlusOutlined />} href="/painel/blog/novo">Novo artigo</GoButton></PageHead>
    <Panel>
      <div className="filters">
        <Segmented aria-label="Situação" value={status} onChange={value => { setStatus(value); setPage(1); }} options={[{ value: 'all', label: `Todos (${posts.length})` }, { value: 'published', label: `Publicados (${count('published')})` }, { value: 'scheduled', label: `Agendados (${count('scheduled')})` }, { value: 'draft', label: `Rascunhos (${count('draft')})` }]} />
        <Input.Search allowClear aria-label="Buscar artigo" placeholder="Título, categoria ou URL" value={term} onChange={event => { setTerm(event.target.value); setPage(1); }} />
        <Select aria-label="Ordenar por" value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Mais recentes' }, { value: 'oldest', label: 'Mais antigos' }, { value: 'title', label: 'Título (A–Z)' }]} />
      </div>
      <Loadable state={state}>
        {rows.slice((current - 1) * size, current * size).map(post => <article className="library" key={post.slug}>
          <Thumb src={post.coverUrl || defaultBlogCover(post.category).path} size={96} />
          <div><p><Tag color={statuses[post.status]?.[1]}>{statuses[post.status]?.[0] || 'Rascunho'}</Tag><small>{post.category || 'Sem categoria'}</small></p><h2><A href={edit(post)}>{post.title}</A></h2>{post.description && <p className="clamp">{post.description}</p>}
            <small>{post.publishAt ? 'Publicação' : 'Atualizado'}: {when(date(post)) || 'sem data'} · {post.productIds?.length || 0} produtos</small></div>
          <div className="actions"><GoButton icon={<EditOutlined />} href={edit(post)} aria-label={`Editar artigo: ${post.title}`}>Editar</GoButton>
            {isPublic(post) && <Dropdown trigger={['click']} menu={{ items: [{ key: 'site', label: <a href={`${boot.site}/blog/${encodeURIComponent(post.slug)}`} target="_blank" rel="noopener">Ver no site</a> }, { key: 'story', label: 'Criar Web Story', onClick: () => void go(`/painel/stories/novo?artigo=${encodeURIComponent(post.slug)}`) }] }}><Button icon={<EllipsisOutlined />} aria-label={`Mais ações: ${post.title}`} /></Dropdown>}</div>
        </article>)}
        {!rows.length && <Empty description={posts.length ? 'Nenhum resultado para estes filtros.' : 'Seu primeiro artigo começa aqui. Clique em Novo artigo.'} />}
        <Pagination align="end" hideOnSinglePage current={current} pageSize={size} total={rows.length} onChange={setPage} showSizeChanger={false} />
      </Loadable>
    </Panel>
  </>;
}
