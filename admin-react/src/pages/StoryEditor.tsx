import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, LeftOutlined, PictureOutlined, PlusOutlined, RightOutlined, RobotOutlined, SaveOutlined } from '@ant-design/icons';
import { Alert, Button, Checkbox, Input, Segmented, Select, Skeleton } from 'antd';
import { useState } from 'react';
import { api, isHttps, notify, replaceUrl, slugify, useAction, useGuard, useLoad, validSlug, type PageData } from '../core';
import { Field, PageHead, Panel } from '../ui';
import { isPublic, type Post } from './Blog';
import type { Slide, Story } from './Stories';

const size = (slide: Slide) => slide.heading.length + slide.body.length;
export default function StoryEditor({ page }: { page: PageData }) {
  const [story, setStory] = useState<Story | null>(null), [articles, setArticles] = useState<Post[]>([]), [article, setArticle] = useState(''), [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [poster, setPoster] = useState(''), [index, setIndex] = useState(0), [dirty, setDirty] = useState(false), [busy, run] = useAction();
  useGuard(dirty, 'As alterações deste story ainda não foram salvas.');
  const loadProducts = async (slug: string, posts = articles) => { const ids = posts.find(item => item.slug === slug)?.productIds || []; setProducts(ids.length ? (await api('blog/products', 'POST', { productIds: ids })).products : []); };
  const state = useLoad(async () => {
    const [{ stories }, { posts }] = await Promise.all([api('stories'), api('blog')]);
    setArticles(posts);
    if (page.slug) {
      const found: Story | undefined = stories.find((item: Story) => item.slug === page.slug);
      if (!found) throw new Error('Story não encontrado.');
      await loadProducts(found.articleSlug, posts);
      setStory({ ...found, coverBackground: found.coverBackground ?? true }); setArticle(found.articleSlug);
      setPoster(found.slides[0]?.productId || posts.find((item: Post) => item.slug === found.articleSlug)?.coverProductId || '');
    } else { const wanted = new URL(location.href).searchParams.get('artigo') || ''; if (posts.some((item: Post) => item.slug === wanted && isPublic(item))) setArticle(wanted); }
    return true;
  });
  const set = (change: Partial<Story>) => { setStory(old => old && { ...old, ...change }); setDirty(true); };
  const setSlide = (at: number, change: Partial<Slide>) => { setStory(old => old && { ...old, slides: old.slides.map((slide, i) => i === at ? { ...slide, ...change } : slide) }); setDirty(true); setIndex(at); };
  const back: [string, string] = ['/painel/stories', 'Todos os stories'];
  if (!state.data) return <><PageHead title={page.title} back={back} />{state.error ? <Alert type="error" showIcon title={state.error} action={<Button onClick={state.reload}>Tentar de novo</Button>} /> : <Skeleton active />}</>;

  const generate = async () => {
    if (!article) throw new Error('Escolha um artigo publicado.');
    if (story && !await notify.confirm({ title: 'Gerar as telas de novo?', content: 'As telas deste editor serão substituídas. O que já está salvo só muda quando você salvar.', ok: 'Gerar de novo' })) return;
    const result = await api('stories/generate', 'POST', { articleSlug: article });
    await loadProducts(article);
    setStory({ coverBackground: true, posterUrl: '', author: '', ...result.story, ...(story?.revision ? { slug: story.slug, revision: story.revision } : { revision: result.story.revision ?? 0 }), status: 'draft', reviewed: false });
    setIndex(0); setDirty(true); notify.ok('Telas geradas. Confira as imagens e prepare a capa antes de publicar.');
  };
  const source = <Panel title="Artigo de origem" text="A IA adapta somente as informações do artigo revisado e cria um rascunho para você conferir.">
    <div className="filters"><Select className="grow" aria-label="Artigo publicado" showSearch={{ optionFilterProp: 'label' }} placeholder="Escolha um artigo publicado" value={article || undefined} onChange={setArticle} options={articles.filter(isPublic).map(item => ({ value: item.slug, label: item.title }))} /><Button type={story ? 'default' : 'primary'} icon={<RobotOutlined />} loading={busy === 'generate'} onClick={() => run('generate', generate)}>{story ? 'Gerar de novo' : 'Gerar telas com IA'}</Button></div></Panel>;
  if (!story) return <><PageHead title={page.title} back={back} />{source}</>;

  const current = Math.min(index, story.slides.length - 1), slide = story.slides[current];
  // Slides without a product use the cover as background, like the public player.
  const background = story.coverBackground && story.posterUrl && !slide.productId ? { url: story.posterUrl, fit: 'cover' as const } : { url: slide.imageUrl, fit: slide.fit };
  const move = (at: number, delta: number) => { const slides = [...story.slides]; [slides[at], slides[at + delta]] = [slides[at + delta], slides[at]]; set({ slides }); setIndex(at + delta); };
  const slideImage = async (at: number) => {
    const { heading, body, productId } = story.slides[at];
    const result = await api('blog/image', 'POST', { title: story.title, topic: `${heading}. ${body}`, format: 'story', productIds: productId ? [productId] : [], coverProductId: productId });
    setSlide(at, { imageUrl: result.url, fit: 'cover' }); notify.ok('Imagem vertical pronta. Confira a tela; salve o story para aplicar.');
  };
  const posterAi = async () => {
    const post = articles.find(item => item.slug === story.articleSlug);
    const result = await api('blog/image', 'POST', { title: story.title, topic: post?.title || story.title, format: 'story-poster', productIds: post?.productIds || [], coverProductId: poster });
    set({ posterUrl: result.url, coverBackground: true }); setIndex(0); notify.ok('Capa gerada e aplicada ao fundo das telas gerais. Confira a prévia e salve o story.');
  };
  const posterFromSlide = async () => { const result = await api('stories/poster', 'POST', { imageUrl: story.slides[0]?.imageUrl }); set({ posterUrl: result.posterUrl }); notify.ok('Capa vertical preparada. Salve o story para aplicar.'); };
  const save = async () => {
    if (!story.title.trim() || !story.description.trim()) throw new Error('Informe o título e a descrição do story.');
    if (!validSlug(story.slug)) throw new Error('A URL usa apenas letras minúsculas, números e hífens.');
    const long = story.slides.findIndex(item => size(item) > 180);
    if (long >= 0) { setIndex(long); throw new Error(`Reduza a tela ${long + 1}: título e texto somam até 180 caracteres.`); }
    const { story: saved } = await api('stories', 'POST', story);
    setStory({ ...saved, coverBackground: saved.coverBackground ?? true }); setDirty(false);
    replaceUrl(`/painel/stories/${encodeURIComponent(saved.slug)}/editar`);
    notify.ok('Story salvo' + (saved.status === 'published' ? ' e publicado.' : ' como rascunho.'));
  };
  return <>
    <PageHead title={story.revision ? story.title || page.title : 'Novo Web Story'} back={back} />
    {source}
    <div className="split story">
      <div className="stack">
        <Panel title="Informações"><div className="stack">
          <Field label="Título" required><Input name="title" showCount maxLength={70} value={story.title} onChange={event => { const title = event.target.value; set({ title, ...(!story.revision && (!story.slug || story.slug === slugify(story.title)) ? { slug: slugify(title) } : {}) }); }} /></Field>
          <Field label="URL" required><Input name="slug" maxLength={140} readOnly={story.revision > 0} value={story.slug} onChange={event => set({ slug: event.target.value })} /></Field>
          <Field label="Descrição" required><Input.TextArea name="description" showCount rows={2} maxLength={200} value={story.description} onChange={event => set({ description: event.target.value })} /></Field>
          <Field label="Autor"><Input name="author" maxLength={120} value={story.author} onChange={event => set({ author: event.target.value })} /></Field></div></Panel>
        <Panel title="Capa vertical" text="Fotografia em 768 × 1024, sem faixas nem texto. Telas ligadas a um produto mantêm a própria foto.">
          <div className="poster"><div className="stack">
            <Field label="Produto de referência"><Select value={poster} onChange={setPoster} options={[{ value: '', label: 'Automático: maior oferta ativa do artigo' }, ...products.map(item => ({ value: item.id, label: item.name }))]} /></Field>
            <div className="actions"><Button type="primary" icon={<PictureOutlined />} loading={busy === 'poster'} onClick={() => run('poster', posterAi)}>Gerar capa com IA</Button><Button loading={busy === 'first'} onClick={() => run('first', posterFromSlide)}>Usar imagem da primeira tela</Button></div>
            <Field label="Imagem da capa (HTTPS)"><Input name="posterUrl" type="url" value={story.posterUrl} onChange={event => { const posterUrl = event.target.value; set({ posterUrl, ...(isHttps(posterUrl) ? { coverBackground: true } : {}) }); }} /></Field>
            <Checkbox checked={story.coverBackground} onChange={event => set({ coverBackground: event.target.checked })}>Usar a capa como fundo das telas gerais</Checkbox></div>
            {isHttps(story.posterUrl) && <img src={story.posterUrl} alt="Prévia da capa vertical do story" />}</div></Panel>
        <Panel title={`Telas (${story.slides.length})`} text="De 4 a 12 telas. Título e texto somam até 180 caracteres. Cada imagem gerada usa a API da OpenAI.">
          {story.slides.map((item, at) => <section key={at} className={`sub-card ${at === current ? 'on' : ''}`} aria-label={`Tela ${at + 1}`} onFocus={() => setIndex(at)}>
            <div className="slide-head"><h3>Tela {at + 1}</h3><small className={size(item) > 180 ? 'over' : ''}>{size(item)}/180</small><Button size="small" type="text" icon={<ArrowUpOutlined />} disabled={!at} aria-label={`Subir tela ${at + 1}`} onClick={() => move(at, -1)} /><Button size="small" type="text" icon={<ArrowDownOutlined />} disabled={at === story.slides.length - 1} aria-label={`Descer tela ${at + 1}`} onClick={() => move(at, 1)} /><Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={story.slides.length <= 4} aria-label={`Remover tela ${at + 1}`} onClick={() => { set({ slides: story.slides.filter((_, i) => i !== at) }); setIndex(Math.max(0, at - 1)); }} /></div>
            <div className="stack"><Field label="Título"><Input maxLength={60} value={item.heading} onChange={event => setSlide(at, { heading: event.target.value })} /></Field><Field label="Texto"><Input.TextArea rows={2} maxLength={180} value={item.body} onChange={event => setSlide(at, { body: event.target.value })} /></Field>
              <div className="form-grid two"><Field label="Produto"><Select value={item.productId || ''} onChange={productId => setSlide(at, { productId })} options={[{ value: '', label: 'Imagem ilustrativa do assunto' }, ...[...new Set([...(articles.find(post => post.slug === story.articleSlug)?.productIds || []), item.productId])].filter(Boolean).map(id => ({ value: id, label: products.find(product => product.id === id)?.name || id }))]} /></Field>
                <Field label="Enquadramento"><Select value={item.fit} onChange={fit => setSlide(at, { fit })} options={[{ value: 'cover', label: 'Preencher a tela' }, { value: 'contain', label: 'Mostrar produto inteiro' }]} /></Field>
                <Field label="Imagem (HTTPS)"><Input type="url" maxLength={2000} value={item.imageUrl} onChange={event => setSlide(at, { imageUrl: event.target.value })} /></Field>
                <Field label="Descrição da imagem"><Input maxLength={250} value={item.imageAlt} onChange={event => setSlide(at, { imageAlt: event.target.value })} /></Field></div>
              <div><Button icon={<PictureOutlined />} loading={busy === `slide-${at}`} disabled={!!busy && busy !== `slide-${at}`} onClick={() => run(`slide-${at}`, () => slideImage(at))}>Gerar imagem vertical</Button></div></div></section>)}
          <Button icon={<PlusOutlined />} disabled={story.slides.length >= 12} onClick={() => { set({ slides: [...story.slides, { heading: 'Nova dica', body: 'Escreva uma orientação útil.', imageUrl: '', imageAlt: '', productId: '', fit: 'cover' }] }); setIndex(story.slides.length); }}>Adicionar tela</Button></Panel>
      </div>
      <aside className="story-side">
        <div className="phone" data-fit={background.fit} aria-label="Prévia do story">{isHttps(background.url) && <img src={background.url} alt={slide.imageAlt} style={{ objectFit: background.fit }} />}<div className="phone-copy"><span>ComparaCel</span><strong>{slide.heading}</strong><p>{slide.body}</p>{current === story.slides.length - 1 && <em>Ler o guia e comparar produtos</em>}</div></div>
        <div className="actions center"><Button icon={<LeftOutlined />} aria-label="Tela anterior" disabled={!current} onClick={() => setIndex(current - 1)} /><span role="status">Tela {current + 1} de {story.slides.length}</span><Button icon={<RightOutlined />} aria-label="Próxima tela" disabled={current === story.slides.length - 1} onClick={() => setIndex(current + 1)} /></div>
        <Panel title="Publicação"><div className="stack"><Field label="Situação"><Segmented block value={story.status} onChange={value => set({ status: value as Story['status'] })} options={[{ value: 'draft', label: 'Rascunho' }, { value: 'published', label: 'Publicado' }]} /></Field><Checkbox checked={story.reviewed} onChange={event => set({ reviewed: event.target.checked })}>Revisei o conteúdo, as fontes do artigo e as imagens de todas as telas.</Checkbox></div></Panel>
      </aside>
    </div>
    <div className="save-bar"><span role="status">{dirty ? 'Há alterações não salvas.' : 'Tudo salvo.'}</span><Button type="primary" icon={<SaveOutlined />} loading={busy === 'save'} onClick={() => run('save', save)}>Salvar story</Button></div>
  </>;
}
