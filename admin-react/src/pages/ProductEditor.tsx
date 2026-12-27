import { DeleteOutlined, EditOutlined, ExportOutlined, LinkOutlined, PlusOutlined, RobotOutlined, SaveOutlined, UploadOutlined } from '@ant-design/icons';
import { Alert, Button, Card, ConfigProvider, Empty, Input, InputNumber, Modal, Select, Switch, Table, Tabs, Tag, Upload } from 'antd';
import { useMemo, useState } from 'react';
import { api, boot, can, go, money, notify, plain, refOptions, releaseGuards, replaceUrl, slugify, useAction, useGuard, validSlug, type Highlight, type Offer, type PageData, type Product, type Spec } from '../core';
import { Field, GoButton, PageHead, Thumb } from '../ui';

const blank: Product = { id: '', revision: 0, name: '', description: '', brandId: '', category: '', imageUrl: '', isActive: false, overallScore: 0, metaTitle: '', metaDescription: '', specs: [], offers: [], highlights: [] };
const yesNo = [{ value: '', label: 'Não informado' }, { value: 'true', label: 'Sim' }, { value: 'false', label: 'Não' }];

function SpecValue({ spec, onChange, ...props }: { spec: Spec; onChange: (value: string) => void; id?: string; 'aria-label'?: string }) {
  return spec.type === 'bool' ? <Select {...props} value={['true', 'false'].includes(spec.value) ? spec.value : ''} options={yesNo} onChange={onChange} />
    : <Input {...props} value={spec.value} onChange={event => onChange(event.target.value)} suffix={spec.unit && <small>{spec.unit}</small>} />;
}
function Specs({ specs, onChange }: { specs: Spec[]; onChange: (specs: Spec[]) => void }) {
  const [filter, setFilter] = useState(''), [editing, setEditing] = useState<{ index: number; spec: Spec } | null>(null);
  const rows = specs.map((spec, index) => ({ spec, index })).filter(({ spec }) => plain(`${spec.name} ${spec.group} ${spec.value}`).includes(plain(filter)));
  const change = (index: number, value: Partial<Spec>) => onChange(specs.map((spec, i) => i === index ? { ...spec, ...value } : spec));
  const set = (value: Partial<Spec>) => setEditing(old => old && { ...old, spec: { ...old.spec, ...value } });
  const finish = () => {
    const { index, spec } = editing!, next = { ...spec, name: spec.name.trim(), slug: spec.slug.trim() || slugify(spec.name) };
    if (!next.name) return notify.error('Informe o nome da especificação.');
    onChange(index < specs.length ? specs.map((old, i) => i === index ? next : old) : [...specs, next]);
    setEditing(null);
  };
  return <>
    <div className="filters"><Input allowClear aria-label="Filtrar especificações" placeholder={`Filtrar ${specs.length} especificações`} value={filter} onChange={event => setFilter(event.target.value)} />
      <Button icon={<PlusOutlined />} onClick={() => setEditing({ index: specs.length, spec: { slug: '', name: '', group: 'Especificações', type: 'text', value: '', unit: '', higherIsBetter: null, order: 0 } })}>Adicionar especificação</Button></div>
    <Table size="small" rowKey="index" dataSource={rows} pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }} scroll={{ x: 620 }} locale={{ emptyText: 'Nenhuma especificação cadastrada.' }} columns={[
      { title: 'Especificação', width: '38%', render: (_, { spec }) => <><strong>{spec.name || spec.slug}</strong><br /><small>{spec.group}</small></> },
      { title: 'Valor', render: (_, { spec, index }) => <SpecValue aria-label={`Valor de ${spec.name}`} spec={spec} onChange={value => change(index, { value })} /> },
      { title: '', width: 96, align: 'right', render: (_, { spec, index }) => <><Button type="text" icon={<EditOutlined />} aria-label={`Editar ${spec.name}`} onClick={() => setEditing({ index, spec })} /><Button type="text" danger icon={<DeleteOutlined />} aria-label={`Remover ${spec.name}`} onClick={() => onChange(specs.filter((_, i) => i !== index))} /></> },
    ]} />
    <Modal open={!!editing} title={editing && editing.index < specs.length ? 'Editar especificação' : 'Nova especificação'} okText="Aplicar" cancelText="Cancelar" onOk={finish} onCancel={() => setEditing(null)}>{editing && <div className="form-grid two">
      <Field label="Nome" required><Input value={editing.spec.name} onChange={event => set({ name: event.target.value })} /></Field>
      <Field label="Identificador" hint="Vazio: criado a partir do nome."><Input value={editing.spec.slug} onChange={event => set({ slug: event.target.value })} /></Field>
      <Field label="Grupo"><Input value={editing.spec.group} onChange={event => set({ group: event.target.value })} /></Field>
      <Field label="Tipo"><Select value={editing.spec.type} onChange={type => set({ type })} options={[{ value: 'text', label: 'Texto' }, { value: 'number', label: 'Número' }, { value: 'bool', label: 'Sim/não' }]} /></Field>
      <Field label="Valor"><SpecValue spec={editing.spec} onChange={value => set({ value })} /></Field>
      <Field label="Unidade"><Input value={editing.spec.unit} onChange={event => set({ unit: event.target.value })} /></Field>
      <Field label="Maior é melhor"><Select value={editing.spec.higherIsBetter === null ? '' : String(editing.spec.higherIsBetter)} onChange={value => set({ higherIsBetter: value === '' ? null : value === 'true' })} options={[{ value: '', label: 'Sem critério' }, { value: 'true', label: 'Sim' }, { value: 'false', label: 'Não' }]} /></Field>
      <Field label="Ordem"><InputNumber min={0} precision={0} value={editing.spec.order} onChange={order => set({ order: order ?? 0 })} /></Field>
    </div>}</Modal>
  </>;
}

type Reload = { index: number; line: string; result?: any };
function Offers({ product, stores, update }: { product: Product; stores: { value: string; label: string }[]; update: (change: Partial<Product>) => void }) {
  const { offers } = product, [reload, setReload] = useState<Reload | null>(null), [busy, run] = useAction();
  const change = (index: number, value: Partial<Offer>) => update({ offers: offers.map((offer, i) => i === index ? { ...offer, ...value } : offer) });
  const storeName = (offer: Offer) => stores.find(store => store.value === offer.storeId)?.label || offer.storeId;
  const source = (offer: Offer) => /amazon/i.test(storeName(offer)) ? 'amazon' : /mercado livre/i.test(storeName(offer)) ? 'mercadolivre' : null;
  const find = async () => {
    const result = await api('products/reload-preview', 'POST', { source: source(offers[reload!.index]), line: reload!.line, downloadImages: true });
    setReload(old => old && { ...old, result });
  };
  return <>
    {offers.length ? <div className="offer-list">{offers.map((offer, index) => <Card key={offer.id || index} size="small" title={storeName(offer) || 'Nova oferta'} extra={<Switch checked={offer.available} onChange={available => change(index, { available })} checkedChildren="Disponível" unCheckedChildren="Indisponível" aria-label="Oferta disponível" />}>
      <div className="form-grid offer">
        <Field label="Loja" required><Select showSearch={{ optionFilterProp: 'label' }} value={offer.storeId || undefined} placeholder="Escolha" options={stores} onChange={storeId => change(index, { storeId, externalId: '' })} /></Field>
        <Field label="Preço"><InputNumber min={0} step={0.01} precision={2} decimalSeparator="," prefix="R$" value={offer.price} onChange={price => change(index, { price })} /></Field>
        <Field label="Link de afiliado" className="grow" hint={offer.externalId ? `Anúncio ${offer.externalId}` : undefined}><Input type="url" value={offer.url} onChange={event => change(index, { url: event.target.value, externalId: '' })} /></Field>
      </div>
      <div className="actions">
        {offer.url && <Button size="small" icon={<ExportOutlined />} href={/^https?:\/\//.test(offer.url) ? offer.url : undefined} target="_blank" rel="noopener noreferrer">Abrir anúncio</Button>}
        {source(offer) ? <Button size="small" icon={<LinkOutlined />} onClick={() => setReload({ index, line: offer.url })}>Trocar link e buscar dados</Button> : <small className="muted">Nesta loja, atualize os dados pela extensão.</small>}
        <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => update({ offers: offers.filter((_, i) => i !== index) })}>Remover oferta</Button>
      </div>
    </Card>)}</div> : <Empty description="Nenhuma oferta cadastrada." />}
    <Button icon={<PlusOutlined />} onClick={() => update({ offers: [...offers, { id: 'offer-' + crypto.randomUUID().replaceAll('-', ''), storeId: stores[0]?.value || '', price: null, url: '', externalId: '', available: true }] })}>Adicionar oferta</Button>
    <Modal open={!!reload} title="Trocar link e buscar dados" onCancel={() => setReload(null)} footer={reload?.result ? [<Button key="no" onClick={() => setReload(null)}>Cancelar</Button>, <Button key="ok" type="primary" onClick={() => {
      const collected = reload.result.collected, brand = boot.page.brands?.find(item => slugify(item.name || '') === slugify(collected.brand || ''));
      update({
        name: collected.name, description: collected.description || product.description, imageUrl: collected.imageUrl || product.imageUrl, ...(brand ? { brandId: brand.id } : {}), ...(collected.specs?.length ? { specs: collected.specs } : {}),
        offers: offers.map((offer, i) => i === reload.index ? { ...offer, url: collected.buyUrl, price: collected.price ?? null, externalId: collected.externalId, available: true } : offer),
      });
      setReload(null); notify.ok('Dados aplicados à edição. Confira e salve a ficha para publicar.');
    }}>Aplicar dados à edição</Button>] : [<Button key="no" onClick={() => setReload(null)}>Cancelar</Button>, <Button key="find" type="primary" loading={busy === 'find'} disabled={!reload?.line.trim()} onClick={() => run('find', find)}>Buscar dados</Button>]}>
      {reload && <><Field label="Novo link do mesmo produto" hint="Mercado Livre: link de afiliado e URL completa do anúncio, separados por espaço."><Input.TextArea rows={3} value={reload.line} onChange={event => setReload({ index: reload.index, line: event.target.value })} /></Field>
        {reload.result && <Alert type="info" title={reload.result.collected.name} description={<>{reload.result.collected.brand} · {money(reload.result.collected.price)} · {reload.result.collected.specs?.length || 0} especificações{reload.result.warnings?.map((warning: string) => <p key={warning}>{warning}</p>)}</>} />}</>}
    </Modal>
  </>;
}

function Highlights({ items, onChange }: { items: Highlight[]; onChange: (items: Highlight[]) => void }) {
  return <div className="form-grid two">{([['pro', 'Pontos positivos'], ['con', 'Pontos negativos']] as const).map(([kind, title]) => <div key={kind}><h3>{title}</h3>
    {items.map((item, index) => item.kind === kind && <div className="inline-row" key={index}><Input aria-label={title} value={item.text} onChange={event => onChange(items.map((old, i) => i === index ? { ...old, text: event.target.value } : old))} /><Button type="text" danger icon={<DeleteOutlined />} aria-label="Remover ponto" onClick={() => onChange(items.filter((_, i) => i !== index))} /></div>)}
    <Button icon={<PlusOutlined />} onClick={() => onChange([...items, { kind, text: '' }])}>Adicionar</Button></div>)}</div>;
}

export default function ProductEditor({ page }: { page: PageData }) {
  const { editor, productId } = page, merged = Boolean(editor.mergedInto), locked = merged || !page.canSave;
  const [product, setProduct] = useState<Product>({ ...blank, ...editor.product }), [dirty, setDirty] = useState(false), [tab, setTab] = useState('dados'), [report, setReport] = useState<any>(null), [busy, run] = useAction();
  useGuard(dirty && !locked, 'As alterações desta ficha ainda não foram salvas.');
  const update = (change: Partial<Product>) => { setProduct(old => ({ ...old, ...change })); setDirty(true); };
  const stores = useMemo(() => refOptions(editor.stores, 'id'), [editor.stores]);
  const save = async (value = product) => {
    const missing: [boolean, string, string][] = [[!value.name.trim(), 'dados', 'Informe o nome do produto.'], [!validSlug(value.id), 'dados', 'O identificador usa apenas letras minúsculas, números e hífens.'], [!value.brandId, 'dados', 'Escolha a marca.'], [!value.category, 'dados', 'Escolha a categoria.']];
    const problem = missing.find(([failed]) => failed);
    if (problem) { setTab(problem[1]); throw new Error(problem[2]); }
    const result = await api('products' + (productId ? `/${encodeURIComponent(productId)}` : ''), productId ? 'PATCH' : 'POST', value);
    setProduct({ ...value, ...result.product }); setDirty(false);
    notify.ok('Produto salvo. Preços, ofertas e catálogo atualizados.');
    if (!productId) { releaseGuards(); replaceUrl(`/painel/produtos/${encodeURIComponent(result.product.id)}`); await go(location.href, false); }
  };
  const upload = async (file: File) => {
    const data = new FormData(); data.append('image', file);
    const result = await api('upload', 'POST', data);
    update({ imageUrl: result.url }); notify.ok('Imagem enviada. Salve a ficha para aplicar.');
  };
  const suggest = async () => {
    setReport(null);
    const result = await api('specs-ai', 'POST', { action: 'suggest', id: product.id, specs: product.specs });
    setReport(result);
    if (!result.found) throw new Error('A IA não confirmou o modelo exato. Nada foi alterado.');
    if (!result.added.length && !result.filled.length) return notify.ok('Nenhuma especificação nova foi encontrada.');
    const next = { ...product, specs: result.specs }; setProduct(next); setDirty(true);
    await save(next);
  };
  const remove = async () => {
    if (!await notify.confirm({ title: 'Excluir este produto?', content: 'A ficha e seus vínculos de importação são excluídos. Esta ação não pode ser desfeita.', ok: 'Excluir produto', danger: true })) return;
    await api(`products/${encodeURIComponent(product.id)}`, 'DELETE', { revision: product.revision });
    releaseGuards(); notify.ok('Produto excluído.'); await go('/painel/produtos');
  };
  const text = (key: 'name' | 'id' | 'imageUrl' | 'metaTitle' | 'metaDescription' | 'description') => ({ value: product[key], onChange: (event: { target: { value: string } }) => update({ [key]: event.target.value }) });
  return <ConfigProvider componentDisabled={locked}>
    <PageHead title={productId ? product.name || 'Editar produto' : 'Novo produto'} back={['/painel/produtos', 'Produtos']}>
      {productId && <ConfigProvider componentDisabled={false}><Button href={`${boot.site}/produto/${encodeURIComponent(productId)}`} target="_blank" rel="noopener" icon={<ExportOutlined />}>Ver no site</Button></ConfigProvider>}
      {productId && can('products.delete') && <Button danger icon={<DeleteOutlined />} loading={busy === 'delete'} onClick={() => run('delete', remove)}>Excluir</Button>}
    </PageHead>
    {merged && <Alert className="status" type="warning" showIcon title="Esta ficha foi unida a outra. Edite a ficha de destino." action={<ConfigProvider componentDisabled={false}><GoButton href={`/painel/produtos/${encodeURIComponent(editor.mergedInto)}`}>Abrir ficha de destino</GoButton></ConfigProvider>} />}
    <form noValidate onSubmit={event => { event.preventDefault(); void run('save', () => save()); }}>
      <div className="editor">
        <Card className="panel"><ConfigProvider componentDisabled={locked}><Tabs activeKey={tab} onChange={setTab} items={[
          { key: 'dados', label: 'Dados', children: <div className="stack">
            <Field label="Nome" required><Input name="name" maxLength={300} {...text('name')} onChange={event => { const name = event.target.value; update({ name, ...(!productId && (!product.id || product.id === slugify(product.name)) ? { id: slugify(name) } : {}) }); }} /></Field>
            <Field label="Identificador / URL" required hint={productId ? 'O endereço da página não muda depois do cadastro.' : `Endereço da página: /produto/${product.id || 'identificador'}`}><Input name="id" maxLength={400} readOnly={!!productId} {...text('id')} /></Field>
            <div className="form-grid two">
              <Field label="Marca" required><Select showSearch={{ optionFilterProp: 'label' }} placeholder="Escolha" value={product.brandId || undefined} onChange={brandId => update({ brandId })} options={refOptions(page.brands, 'id')} /></Field>
              <Field label="Categoria" required><Select showSearch={{ optionFilterProp: 'label' }} placeholder="Escolha" value={product.category || undefined} onChange={category => update({ category })} options={refOptions(page.categories)} /></Field>
            </div>
            <Field label="Descrição"><Input.TextArea name="description" autoSize={{ minRows: 5, maxRows: 16 }} maxLength={50000} {...text('description')} /></Field>
          </div> },
          { key: 'ofertas', label: `Ofertas (${product.offers.length})`, children: <Offers product={product} stores={stores} update={update} /> },
          { key: 'ficha', label: `Ficha técnica (${product.specs.length})`, children: <>
            {page.canSave && productId && <div className="ai-box"><Button icon={<RobotOutlined />} loading={busy === 'ai'} onClick={() => run('ai', suggest)}>Completar ficha com IA</Button><span>{busy === 'ai' ? 'Pesquisando a ficha oficial na web. Pode levar até um minuto e meio…' : 'Pesquisa a ficha oficial na web, acrescenta só o que falta e salva a ficha automaticamente.'}</span></div>}
            {report && <Alert className="status" closable type={report.found ? 'success' : 'warning'} onClose={() => setReport(null)} title={report.found ? `Modelo identificado: ${report.identity || '—'} · ${report.added.length} novas · ${report.filled.length} preenchidas` : 'Modelo exato não confirmado.'} description={<>
              {report.notes && <p>{report.notes}</p>}
              <ul>{[...(report.added || []).map((item: any) => ['Nova', item]), ...(report.filled || []).map((item: any) => ['Preenchida', item])].map(([kind, item]: any, index: number) => <li key={index}><Tag>{kind}</Tag>{item.group} › {item.name}: {item.value} {item.unit}</li>)}</ul>
              {report.sources?.length > 0 && <p>Fontes: {report.sources.map((url: string) => <a key={url} href={/^https?:\/\//.test(url) ? url : undefined} target="_blank" rel="noopener noreferrer">{url} </a>)}</p>}</>} />}
            <Specs specs={product.specs} onChange={specs => update({ specs })} /></> },
          { key: 'pontos', label: 'Prós e contras', children: <Highlights items={product.highlights} onChange={highlights => update({ highlights })} /> },
          { key: 'seo', label: 'SEO', children: <div className="stack">
            <Field label="Título SEO" hint="O site passa a usar este título quando você o altera aqui. Vazio ou repetido em outro produto: usa o nome do produto."><Input name="metaTitle" showCount maxLength={70} {...text('metaTitle')} /></Field>
            <Field label="Descrição SEO"><Input.TextArea name="metaDescription" showCount rows={3} maxLength={160} {...text('metaDescription')} /></Field>
            <div className="google" aria-label="Prévia no Google"><small>comparacel.com.br › produto</small><strong>{product.metaTitle || product.name || 'Título da página'}</strong><p>{product.metaDescription || product.description.slice(0, 155) || 'A descrição aparece aqui.'}</p></div>
          </div> },
        ]} /></ConfigProvider></Card>
        <aside className="stack">
          <Card className="panel" title={<h2>Publicação</h2>}>
            <div className="toggle"><span><strong>Publicado no site</strong><small>{product.isActive ? 'Aparece na vitrine e nas buscas.' : 'Escondido dos visitantes.'}</small></span><Switch checked={product.isActive} onChange={isActive => update({ isActive })} aria-label="Publicado no site" /></div>
            <Field label="Índice ComparaCel" hint="De 0 a 10."><InputNumber min={0} max={10} step={0.1} decimalSeparator="," value={product.overallScore} onChange={overallScore => update({ overallScore: overallScore ?? 0 })} /></Field>
          </Card>
          <Card className="panel" title={<h2>Imagem</h2>}>
            <div className="image-box"><Thumb src={product.imageUrl} size={180} alt="Prévia da imagem do produto" /></div>
            <Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} beforeUpload={file => { void run('upload', () => upload(file)); return false; }}><Button block icon={<UploadOutlined />} loading={busy === 'upload'}>Enviar imagem</Button></Upload>
            <Field label="Endereço da imagem" hint="JPG, PNG ou WebP de até 5 MB."><Input name="imageUrl" type="url" {...text('imageUrl')} /></Field>
          </Card>
        </aside>
      </div>
      {page.canSave && !merged && <div className="save-bar"><span role="status">{dirty ? 'Há alterações não salvas.' : productId ? 'Tudo salvo.' : 'Preencha os dados para cadastrar.'}</span><Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={busy === 'save'}>Salvar e atualizar catálogo</Button></div>}
    </form>
  </ConfigProvider>;
}
