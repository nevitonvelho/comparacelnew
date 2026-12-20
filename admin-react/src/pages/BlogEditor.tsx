import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EyeOutlined, ImportOutlined, PictureOutlined, PlusOutlined, SaveOutlined, UploadOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Checkbox, Drawer, Empty, Input, Segmented, Select, Skeleton, Table, Tabs, Tag, Upload } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { defaultBlogCover } from '../../../lib/blog-covers';
import { importArticle, type ImportResult } from '../blog-import';
import { api, ApiError, boot, can, failure, imageUrl, isHttps, money, notify, plain, replaceUrl, slugify, useAction, useGuard, validSlug, type PageData } from '../core';
import { RichText, type RichTextHandle } from '../RichText';
import { Field, PageHead, Thumb } from '../ui';
import { statuses, type Post } from './Blog';

type Product = { id: string; name: string; imageUrl?: string; price?: number | null; specCount?: number };
type Section = Post['sections'][number] & { key: string };
type Draft = Omit<Post, 'sections'> & { sections: Section[] };
const key = () => crypto.randomUUID();
const empty: Post = { slug: '', title: '', description: '', introduction: '', category: '', author: '', authorBio: '', sections: [], productIds: [], sources: [], coverUrl: '', coverAlt: '', coverProductId: '', status: 'draft', reviewed: false, publishAt: '', revision: 0 };
const draftOf = (post: Partial<Post>): Draft => { const value = { ...empty, ...post }; return { ...value, sections: value.sections.map(section => ({ ...section, key: key() })) }; };
/** Bio used in the latest article signed by this person: accounts do not have one. */
const bioOf = (posts: Post[], author: string) => posts.filter(post => post.author === author && post.authorBio).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0]?.authorBio || '';
/** Covers keep up to 1600 px of width: large files slow the article down and may pass the 5 MB limit. */
async function shrinkCover(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use uma imagem JPG, PNG ou WebP.');
  const image = await createImageBitmap(file).catch(() => { throw new Error('Não foi possível ler esta imagem. Tente outro arquivo.'); });
  const scale = Math.min(1, 1600 / image.width);
  if (scale === 1 && file.size <= 400_000) return file;
  const canvas = document.createElement('canvas'); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
  return blob && blob.size < file.size ? new File([blob], 'capa.webp', { type: blob.type }) : file;
}
const count = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
const local = (iso: string) => { const at = new Date(iso); return iso && at.getTime() ? new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; };

export default function BlogEditor({ page }: { page: PageData }) {
  const [post, setPost] = useState<Draft | null>(page.slug ? null : () => draftOf({ author: boot.name })), [version, setVersion] = useState(0), [missing, setMissing] = useState(''), [dirty, setDirty] = useState(false), [tab, setTab] = useState(page.slug ? 'conteudo' : 'pauta'), [busy, run] = useAction();
  const [known, setKnown] = useState<Record<string, Product>>({}), [results, setResults] = useState<Product[]>([]), [status, setStatus] = useState('Busque pela pauta, na aba anterior, ou escolha uma categoria.');
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]), [category, setCategory] = useState(''), [query, setQuery] = useState(''), browse = useRef(0);
  const [brief, setBrief] = useState({ topic: '', contentType: 'product-guide', keyword: '' }), [csv, setCsv] = useState<{ name: string; keywords: any[] } | null>(null), [preview, setPreview] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]), [json, setJson] = useState(''), [report, setReport] = useState<ImportResult | null>(null), [newCategory, setNewCategory] = useState('');
  const editors = useRef(new Map<string, RichTextHandle>());
  useGuard(dirty, 'As alterações deste artigo ainda não foram salvas.');

  const remember = (products: Product[]) => setKnown(old => ({ ...old, ...Object.fromEntries(products.map(product => [product.id, product])) }));
  const show = (value: Partial<Post>) => { editors.current.clear(); setPost(draftOf(value)); setVersion(old => old + 1); if (value.productIds?.length) api('blog/products', 'POST', { productIds: value.productIds }).then(result => remember(result.products), failure); };
  useEffect(() => {
    api('blog').then(result => {
      const stored: Post[] = result.posts; setPosts(stored);
      if (!page.slug) { const bio = bioOf(stored, boot.name); setPost(old => old && old.author === boot.name && !old.authorBio ? { ...old, authorBio: bio } : old); return; }
      const found = stored.find(item => item.slug === page.slug); if (found) show(found); else setMissing('Artigo não encontrado. Volte à lista de artigos.');
    }, error => page.slug ? setMissing(error.message) : failure(error));
    api('blog/products', 'POST', { action: 'categories' }).then(result => setCategories(result.categories), failure);
  }, []);
  const heading = post?.title.trim() || page.title;
  useEffect(() => { document.title = `${heading} · ComparaCel`; }, [heading]);
  if (!post) return <><PageHead title="Editar artigo" back={['/painel/blog', 'Todos os artigos']} />{missing ? <Alert type="error" showIcon title={missing} /> : <Skeleton active paragraph={{ rows: 8 }} />}</>;

  const set = (change: Partial<Draft>) => { setPost(old => old && { ...old, ...change }); setDirty(true); };
  const setSection = (index: number, change: Partial<Section>) => set({ sections: post.sections.map((section, i) => i === index ? { ...section, ...change } : section) });
  /** Current article, with what is typed in the visual editors. */
  const read = async (): Promise<Post> => {
    const intro = await editors.current.get('introduction')!.read();
    const sections = [];
    for (const { key, ...section } of post.sections) { const content = await editors.current.get(key)!.read(); sections.push({ ...section, body: content.text, blocks: content.blocks }); }
    return { ...post, introduction: intro.text, introductionBlocks: intro.blocks, sections };
  };
  /** Reordering remounts the visual editors, so their content is read first. */
  const move = (index: number, delta: number) => run('move', async () => { const value = await read(), list = value.sections; [list[index], list[index + delta]] = [list[index + delta], list[index]]; editors.current.clear(); setPost(draftOf(value)); setVersion(old => old + 1); setDirty(true); });
  const save = async () => {
    const problem = [[!post.title.trim(), 'conteudo', 'Informe o título do artigo.'], [!validSlug(post.slug), 'conteudo', 'A URL usa apenas letras minúsculas, números e hífens.'], [post.sources.some(source => !isHttps(source.url)), 'conteudo', 'As fontes precisam de uma URL HTTPS.'], [!!post.coverUrl && !isHttps(post.coverUrl), 'capa', 'A capa precisa de uma URL HTTPS.'], [!post.category.trim(), 'publicacao', 'Informe a categoria.']].find(([failed]) => failed) as [boolean, string, string] | undefined;
    if (problem) { setTab(problem[1]); throw new Error(problem[2]); }
    const result = await api('blog', 'POST', await read());
    show(result.post); setDirty(false);
    replaceUrl(`/painel/blog/${encodeURIComponent(result.post.slug)}/editar`);
    notify.ok('Artigo salvo. A publicação segue a situação e a data escolhidas.');
  };
  const needTopic = () => { if (!brief.topic.trim()) throw new Error('Informe o assunto do artigo.'); };
  const findProducts = async () => {
    needTopic(); const result = await api('blog/products', 'POST', brief);
    setResults(result.products); remember(result.products); setTab('produtos');
    setStatus(result.products.length ? `${result.products.length} produtos compatíveis com a pauta. Adicione os modelos que deseja incluir.` : 'Nenhum produto compatível com a pauta. Busque pela categoria ou pelo nome.');
  };
  const importJson = async () => {
    const { posts: stored } = await api('blog') as { posts: Post[] }; setPosts(stored);
    const found: Product[] = [];
    const result = await importArticle(json, { slugs: stored.map(item => item.slug), author: boot.name, authorBio: bioOf(stored, boot.name),
      product: async slug => { try { const { products } = await api('blog/products', 'POST', { productIds: [slug] }); if (products[0]) found.push(products[0]); return products[0]?.id || null; } catch (error) { if (error instanceof ApiError && error.status < 500) return null; throw error; } } });
    setReport(result);
    if (!result.article) return;
    if (dirty && !await notify.confirm({ title: 'Substituir o que está no editor?', content: 'O artigo importado ocupa todas as abas. O que você escreveu e não salvou será perdido.', ok: 'Substituir' })) { setReport(null); return; }
    const { brief: nextBrief, post: next } = result.article;
    setBrief(nextBrief); remember(found); editors.current.clear(); setPost(draftOf(next)); setVersion(old => old + 1); setDirty(true);
    notify.ok('Editor preenchido. Confira as abas e salve quando estiver pronto.');
  };
  const catalog = async (nextCategory = category) => {
    const mine = ++browse.current;
    if (!nextCategory && query.trim().length < 2) throw new Error('Escolha uma categoria ou digite pelo menos dois caracteres.');
    const result = await api('blog/products', 'POST', { action: 'browse', category: nextCategory, query: query.trim() });
    if (mine !== browse.current) return;
    setResults(result.products); remember(result.products);
    setStatus(result.products.length ? `${result.products.length} produtos encontrados. Adicione até 8 ao artigo.` : 'Nenhum produto com oferta ativa nesta busca. Tente outra categoria ou nome.');
  };
  const importCsv = async (file: File) => {
    if (file.size > 200000) throw new Error('Use um arquivo de até 200 KB.');
    const text = await file.text(), { keywords } = await api('blog/generate', 'POST', { action: 'import-keywords', keywordCsv: text });
    setCsv({ name: file.name, keywords });
    setBrief(old => ({ ...old, keyword: old.keyword.trim() || keywords[0].keyword, topic: old.topic.trim() || keywords[0].keyword }));
  };
  const uploadCover = async (file: File) => {
    const data = new FormData(); data.append('image', await shrinkCover(file));
    const result = await api('upload', 'POST', data);
    set({ coverUrl: result.url, coverAlt: post.coverAlt || post.title });
    notify.ok('Capa enviada. Confira a descrição e salve o artigo para aplicar.');
  };
  const generateCover = async () => {
    const result = await api('blog/image', 'POST', { title: post.title, topic: brief.topic, category: post.category, productIds: post.productIds, coverProductId: post.coverProductId || '' }), product = result.referenceProduct;
    set({ coverUrl: result.url, coverAlt: post.coverAlt || post.title });
    notify.ok(product ? `Capa gerada com a foto de ${product.name} (${money(product.price)}). Salve o artigo para aplicar.` : 'Capa gerada. Salve o artigo para aplicar.');
  };
  const nameOf = (id: string) => known[id]?.name || id, selected = post.productIds;
  const card = (product: Product, added: boolean) => <article className="pick" key={product.id}><Thumb src={product.imageUrl} size={72} /><div><a href={`${boot.site}/produto/${encodeURIComponent(product.id)}`} target="_blank" rel="noopener">{product.name}</a>{product.specCount !== undefined && <small>{money(product.price)} · {product.specCount} especificações</small>}</div>
    {added ? <Button size="small" danger onClick={() => set({ productIds: selected.filter(id => id !== product.id), coverProductId: post.coverProductId === product.id ? '' : post.coverProductId, sections: post.sections.map(section => section.productId === product.id ? { ...section, productId: '' } : section) })}>Remover</Button>
      : <Button size="small" type="primary" disabled={selected.length >= 8} onClick={() => set({ productIds: [...selected, product.id] })}>Adicionar</Button>}</article>;
  const candidates = results.filter(product => !selected.includes(product.id));

  const typedCategory = newCategory.trim().slice(0, 100), usedCategories = [...new Set([...posts.map(item => item.category), post.category].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const categoryOptions = [...usedCategories.map(value => ({ value, label: value })), ...(typedCategory && !usedCategories.some(value => plain(value) === plain(typedCategory)) ? [{ value: typedCategory, label: `Criar “${typedCategory}”` }] : [])];
  const canUpload = can('products.edit'), standard = defaultBlogCover(post.category);
  return <>
    <PageHead title={post.revision ? post.title || 'Editar artigo' : 'Novo artigo'} back={['/painel/blog', 'Todos os artigos']}><Button icon={<EyeOutlined />} loading={busy === 'preview'} onClick={() => run('preview', async () => { const value = await read(); setPreview([value.title, value.description, value.introduction, ...value.sections.flatMap(section => [section.heading, section.body])].filter(Boolean).join('\n\n')); })}>Prévia do conteúdo</Button></PageHead>
    <Card className="panel"><Tabs activeKey={tab} onChange={setTab} items={[
      { key: 'pauta', label: 'Pauta e importação', children: <div className="stack">
        {post.revision ? <p className="muted">A importação preenche artigos novos. Este já foi salvo: edite o texto na aba Conteúdo.</p> : <>
          <Field label="Importar artigo" hint="Cole o JSON do artigo pronto. Nada é salvo nem publicado: você confere as abas e salva."><Input.TextArea className="json" rows={10} spellCheck={false} placeholder={'{ "titulo": "…", "introducao": "…", "secoes": [ … ] }'} value={json} onChange={event => { setJson(event.target.value); setReport(null); }} /></Field>
          <div className="actions"><Button type="primary" icon={<ImportOutlined />} loading={busy === 'import'} disabled={!json.trim()} onClick={() => run('import', importJson)}>Preencher editor</Button></div>
          {report && <div role="status" className="stack">
            {report.errors.length > 0 && <Alert type="error" showIcon title={report.errors.length === 1 ? 'Corrija 1 ponto do JSON. O editor não foi alterado.' : `Corrija ${report.errors.length} pontos do JSON. O editor não foi alterado.`} description={<ul>{report.errors.map(text => <li key={text}>{text}</li>)}</ul>} />}
            {report.article && <Alert type="success" showIcon title="Editor preenchido, ainda sem salvar" description={`${count(report.article.post.sections.length, 'seção', 'seções')}, ${count(report.article.post.sources.length, 'fonte', 'fontes')}, ${count(report.article.post.productIds.length, 'produto', 'produtos')} e ${count(report.warnings.length, 'aviso', 'avisos')}. Situação: ${statuses[report.article.post.status][0].toLowerCase()}.`} />}
            {report.warnings.length > 0 && <Alert type="warning" showIcon title="Avisos" description={<ul>{report.warnings.map(text => <li key={text}>{text}</li>)}</ul>} />}</div>}</>}
        <h3>Pauta</h3>
        <Field label="Assunto" required><Input value={brief.topic} maxLength={1000} placeholder="Ex.: Como escolher uma TV de 55 polegadas" onChange={event => setBrief({ ...brief, topic: event.target.value })} /></Field>
        <div className="form-grid two"><Field label="Tipo"><Segmented block value={brief.contentType} onChange={contentType => setBrief({ ...brief, contentType })} options={[{ value: 'product-guide', label: 'Guia de compra' }, { value: 'informational', label: 'Informativo' }, { value: 'seo', label: 'SEO' }]} /></Field>
          <Field label="Palavra-chave"><Input value={brief.keyword} maxLength={120} onChange={event => setBrief({ ...brief, keyword: event.target.value })} /></Field></div>
        <div className="actions"><Button loading={busy === 'products'} onClick={() => run('products', findProducts)}>Buscar produtos para o post</Button></div>
        <fieldset><legend>Palavras-chave do concorrente (opcional)</legend><p className="muted">Importe o CSV do Ubersuggest de uma única página, até 100 termos e 200 KB. Vale só enquanto este editor estiver aberto.</p>
          <div className="actions"><Upload accept=".csv,text/csv" showUploadList={false} beforeUpload={file => { void run('csv', () => importCsv(file)); return false; }}><Button icon={<UploadOutlined />} loading={busy === 'csv'}>Importar CSV</Button></Upload>{csv && <Button danger type="text" onClick={() => setCsv(null)}>Remover pesquisa importada</Button>}</div>
          {csv && <><p role="status">{csv.keywords.length} termos importados de {csv.name}. Os números são estimativas.</p><Table size="small" rowKey="keyword" dataSource={csv.keywords} pagination={{ pageSize: 10, hideOnSinglePage: true }} scroll={{ x: 760 }} columns={[{ title: 'Palavra-chave', dataIndex: 'keyword' }, ...([['volume', 'Volume'], ['position', 'Posição'], ['visits', 'Visitas'], ['difficulty', 'Dificuldade']].map(([dataIndex, title]) => ({ title, dataIndex, align: 'right' as const, render: (value: number | null) => value ?? '—' }))), { title: '', render: (_: unknown, item: any) => item.keyword === brief.keyword ? <Tag color="success">Principal</Tag> : <Button size="small" onClick={() => setBrief({ ...brief, keyword: item.keyword })}>Usar como principal</Button> }]} /></>}</fieldset></div> },
      { key: 'produtos', label: `Produtos (${selected.length}/8)`, children: <div className="stack">
        <h3>No artigo</h3>{selected.length ? <div className="picks">{selected.map(id => card(known[id] || { id, name: id }, true))}</div> : <p className="muted">Nenhum produto escolhido.</p>}
        <h3>Buscar no catálogo</h3>
        <div className="filters"><Select aria-label="Categoria do catálogo" showSearch={{ optionFilterProp: 'label' }} value={category} onChange={value => { setCategory(value); if (value) void catalog(value).catch(failure); }} options={[{ value: '', label: 'Todas as categorias' }, ...categories.map(item => ({ value: item.id, label: item.name }))]} />
          <Input.Search aria-label="Nome ou modelo" placeholder="Nome ou modelo" maxLength={120} enterButton="Buscar" loading={busy === 'catalog'} value={query} onChange={event => setQuery(event.target.value)} onSearch={(_, __, info) => { if (info?.source !== 'clear') void run('catalog', () => catalog()); }} /></div>
        <p role="status" className="muted">{status}</p><div className="picks">{candidates.map(product => card(product, false))}</div></div> },
      { key: 'conteudo', label: 'Conteúdo', forceRender: true, children: <div className="stack">
        <Field label="Título" required><Input name="title" showCount maxLength={180} value={post.title} onChange={event => { const title = event.target.value; set({ title, ...(!post.revision && (!post.slug || post.slug === slugify(post.title)) ? { slug: slugify(title).slice(0, 140) } : {}) }); }} /></Field>
        <Field label="URL" required hint={post.revision ? 'O endereço não muda depois do primeiro salvamento.' : `comparacel.com.br/blog/${post.slug || '…'}`}><Input name="slug" maxLength={140} readOnly={post.revision > 0} value={post.slug} onChange={event => set({ slug: event.target.value })} /></Field>
        <Field label="Descrição"><Input.TextArea name="description" showCount rows={2} maxLength={320} value={post.description} onChange={event => set({ description: event.target.value })} /></Field>
        <div className="field"><span className="label">Introdução</span><RichText key={`intro-${version}`} ref={handle => { if (handle) editors.current.set('introduction', handle); }} label="Introdução" text={post.introduction} blocks={post.introductionBlocks} max={6000} onEdit={() => setDirty(true)} /></div>
        <h3>Seções</h3><p className="muted">Use + para inserir blocos e selecione um trecho para formatá-lo. Vincule um produto à seção para mostrar as ofertas dele.</p>
        {post.sections.map((section, index) => <div className="sub-card" key={section.key}>
          <div className="form-grid section"><Field label={`Título da seção ${index + 1}`}><Input value={section.heading} onChange={event => setSection(index, { heading: event.target.value })} /></Field>
            <Field label="Produto desta seção"><Select value={section.productId || ''} onChange={productId => setSection(index, { productId })} options={[{ value: '', label: 'Sem produto' }, ...selected.map(id => ({ value: id, label: nameOf(id) }))]} /></Field></div>
          <RichText ref={handle => { if (handle) editors.current.set(section.key, handle); }} label={`Conteúdo da seção ${index + 1}`} text={section.body} blocks={section.blocks} max={12000} onEdit={() => setDirty(true)} />
          <div className="actions"><Button size="small" icon={<ArrowUpOutlined />} disabled={!index || !!busy} aria-label={`Subir seção ${index + 1}`} onClick={() => move(index, -1)} /><Button size="small" icon={<ArrowDownOutlined />} disabled={index === post.sections.length - 1 || !!busy} aria-label={`Descer seção ${index + 1}`} onClick={() => move(index, 1)} /><Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => set({ sections: post.sections.filter((_, i) => i !== index) })}>Remover seção</Button></div></div>)}
        <div><Button icon={<PlusOutlined />} onClick={() => set({ sections: [...post.sections, { key: key(), heading: '', body: '', productId: '' }] })}>Adicionar seção</Button></div>
        <h3>Fontes consultadas</h3>{post.sources.map((source, index) => <div className="inline-row" key={index}><Input aria-label="Nome da fonte" placeholder="Nome da fonte" value={source.label} onChange={event => set({ sources: post.sources.map((old, i) => i === index ? { ...old, label: event.target.value } : old) })} /><Input aria-label="URL da fonte" type="url" placeholder="https://" value={source.url} onChange={event => set({ sources: post.sources.map((old, i) => i === index ? { ...old, url: event.target.value } : old) })} /><Button type="text" danger icon={<DeleteOutlined />} aria-label="Remover fonte" onClick={() => set({ sources: post.sources.filter((_, i) => i !== index) })} /></div>)}
        <div><Button icon={<PlusOutlined />} onClick={() => set({ sources: [...post.sources, { label: '', url: '' }] })}>Adicionar fonte</Button></div></div> },
      { key: 'capa', label: 'Capa', children: <div className="split even"><div className="stack">
        <Field label="Enviar capa" hint={canUpload ? 'JPG, PNG ou WebP. O ideal é 1600 × 900; imagens maiores são reduzidas antes do envio.' : 'Sua conta não tem permissão para enviar imagens. Use o endereço abaixo.'}><Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} disabled={!canUpload} beforeUpload={file => { void run('cover', () => uploadCover(file)); return false; }}><Button type="primary" icon={<UploadOutlined />} disabled={!canUpload} loading={busy === 'cover'}>{post.coverUrl ? 'Trocar imagem de capa' : 'Subir imagem de capa'}</Button></Upload></Field>
        <Field label="Produto de referência para gerar a capa" hint={selected.length ? 'No automático, usamos o produto com a maior oferta ativa. A imagem é gerada sem texto.' : 'Sem produto no artigo, a imagem é criada a partir do título e da categoria, sem texto.'}><Select value={post.coverProductId || ''} onChange={coverProductId => set({ coverProductId })} options={[{ value: '', label: 'Automático: maior oferta ativa' }, ...selected.map(id => ({ value: id, label: nameOf(id) }))]} /></Field>
        <Button icon={<PictureOutlined />} loading={busy === 'generate-cover'} disabled={!!busy && busy !== 'generate-cover'} onClick={() => run('generate-cover', generateCover)}>Gerar imagem de capa</Button>
        <Field label="Ou cole o endereço da imagem (HTTPS)"><Input name="coverUrl" type="url" value={post.coverUrl} onChange={event => set({ coverUrl: event.target.value })} /></Field>
        <Field label="Descrição da imagem"><Input name="coverAlt" maxLength={250} value={post.coverAlt} onChange={event => set({ coverAlt: event.target.value })} /></Field>
        {post.coverUrl && <div><Button type="text" danger icon={<DeleteOutlined />} onClick={() => set({ coverUrl: '', coverAlt: '' })}>Remover capa</Button></div>}</div>
        <div className="cover">{isHttps(post.coverUrl) ? <img key={post.coverUrl} src={post.coverUrl} alt={post.coverAlt || 'Prévia da capa do artigo'} /> : post.coverUrl ? <Empty description="Informe uma URL HTTPS válida." /> : <figure><img src={imageUrl(standard.path)} alt={standard.alt} /><figcaption>Capa padrão da categoria, usada enquanto não houver outra.</figcaption></figure>}</div></div> },
      { key: 'publicacao', label: 'Publicação', children: <div className="stack">
        <Field label="Situação"><Segmented value={post.status} onChange={value => set({ status: value as Post['status'] })} options={[{ value: 'draft', label: 'Rascunho' }, { value: 'published', label: 'Publicado' }, { value: 'scheduled', label: 'Agendado' }]} /></Field>
        <div className="form-grid two"><Field label="Data de publicação" hint={post.status === 'scheduled' ? 'O artigo aparece no site nesta data.' : 'Vazia: usa o momento da publicação.'}><Input type="datetime-local" value={local(post.publishAt)} onChange={event => set({ publishAt: event.target.value ? new Date(event.target.value).toISOString() : '' })} /></Field>
          <Field label="Categoria" required><Select aria-label="Categoria" placeholder="Escolha uma categoria" showSearch={{ onSearch: setNewCategory }} value={post.category || undefined} onChange={category => { set({ category }); setNewCategory(''); }} options={categoryOptions} /></Field></div>
        <Field label="Autor"><Input name="author" maxLength={120} value={post.author} onChange={event => set({ author: event.target.value })} /></Field>
        <Field label="Sobre o autor (opcional)"><Input.TextArea name="authorBio" rows={3} maxLength={800} value={post.authorBio} onChange={event => set({ authorBio: event.target.value })} /></Field>
        <Checkbox checked={post.reviewed} onChange={event => set({ reviewed: event.target.checked })}>Revisei as informações, fontes e conteúdo antes de publicar.</Checkbox></div> },
    ]} /></Card>
    <div className="save-bar"><span role="status">{dirty ? 'Há alterações não salvas.' : post.revision ? 'Tudo salvo.' : 'Novo artigo.'}</span><Button type="primary" icon={<SaveOutlined />} loading={busy === 'save'} disabled={!!busy && busy !== 'save'} onClick={() => run('save', save)}>Salvar artigo</Button></div>
    <Drawer open={preview !== null} onClose={() => setPreview(null)} size={720} title="Prévia do conteúdo"><div className="text-preview">{preview}</div></Drawer>
  </>;
}
