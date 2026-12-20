import { EditOutlined, ExportOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Tag } from 'antd';
import { api, boot, useLoad } from '../core';
import { A, GoButton, Loadable, PageHead } from '../ui';

export type Slide = { heading: string; body: string; imageUrl: string; imageAlt: string; productId: string; fit: 'cover' | 'contain' };
export type Story = { slug: string; articleSlug: string; title: string; description: string; author: string; posterUrl: string; coverBackground: boolean; slides: Slide[]; status: 'draft' | 'published'; reviewed: boolean; revision: number };
export default function Stories() {
  const state = useLoad(async () => (await api('stories')).stories as Story[]);
  const edit = (story: Story) => `/painel/stories/${encodeURIComponent(story.slug)}/editar`;
  return <>
    <PageHead title="Web Stories" text="Transforme seus guias em histórias visuais para celular."><Button href={`${boot.site}/stories`} target="_blank" rel="noopener" icon={<ExportOutlined />}>Ver no site</Button><Button loading={state.loading && !!state.data} onClick={state.reload}>Recarregar</Button><GoButton type="primary" icon={<PlusOutlined />} href="/painel/stories/novo">Novo Web Story</GoButton></PageHead>
    <Loadable state={state} empty="Crie seu primeiro story a partir de um artigo publicado."><div className="story-grid">{state.data?.map(story => <article key={story.slug}>
      <A href={edit(story)} className="story-cover" aria-label={`Editar ${story.title}`}>{/^https:\/\//.test(story.posterUrl) ? <img src={story.posterUrl} alt="" loading="lazy" /> : <span>Sem capa</span>}</A>
      <div><Tag color={story.status === 'published' ? 'success' : 'default'}>{story.status === 'published' ? 'Publicado' : 'Rascunho'}</Tag><small>{story.slides.length} telas</small><h2>{story.title}</h2>
        <div className="actions"><GoButton size="small" icon={<EditOutlined />} href={edit(story)}>Editar</GoButton>{story.status === 'published' && story.reviewed && <Button size="small" href={`${boot.site}/stories/${encodeURIComponent(story.slug)}`} target="_blank" rel="noopener">Ver no site</Button>}</div></div></article>)}</div></Loadable>
  </>;
}
