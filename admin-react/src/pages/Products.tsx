import { PlusOutlined, RobotOutlined } from '@ant-design/icons';
import { Alert, Button, Collapse, Form, Input, InputNumber, Select, Table, Tag } from 'antd';
import { useState } from 'react';
import { api, ApiError, can, go, money, notify, number, productUrl, refOptions, useAction, useQueue, type PageData } from '../core';
import { A, Field, GoButton, Live, PageHead, Panel, QueueProgress, Thumb } from '../ui';

type Item = { id: string; name: string; specCount?: number; status: 'pending' | 'running' | 'done' | 'nochange' | 'notfound' | 'error'; message?: string };
const labels = { pending: ['Na fila', 'default'], running: ['Pesquisando…', 'processing'], done: ['Salvo', 'success'], nochange: ['Sem novidades', 'default'], notfound: ['Modelo não confirmado', 'warning'], error: ['Falhou', 'error'] } as const;

/** Bulk spec sheets: one product at a time, saved through the normal product update. */
function SpecsBatch({ page }: { page: PageData }) {
  const { products, categories } = page;
  const [category, setCategory] = useState(products.category || ''), [status, setStatus] = useState(products.status === 'draft' ? 'all' : 'active');
  const [maxSpecs, setMax] = useState<number | null>(Number(products.specs || 8)), [limit, setLimit] = useState<number | null>(50);
  const [busy, run] = useAction();
  const queue = useQueue<Item[]>('comparacel-specs-ai', [], saved => Array.isArray(saved) ? saved.filter(i => i && typeof i.id === 'string').map(i => ({ ...i, status: i.status === 'running' ? 'pending' : i.status })) : null);
  const items = queue.data, count = (...status: Item['status'][]) => items.filter(item => status.includes(item.status)).length;
  const build = async () => {
    const result = await api('specs-ai', 'POST', { action: 'candidates', category, status, maxSpecs: maxSpecs ?? 8, limit: limit ?? 50 });
    queue.set(result.items.map((item: Item) => ({ ...item, status: 'pending' })));
    notify.ok(result.items.length ? `${result.items.length} produtos na fila${result.total > result.items.length ? ` (de ${result.total} encontrados)` : ''}. Confira e clique em Iniciar.` : 'Nenhum produto com ficha incompleta nesses filtros.');
  };
  const start = () => queue.start(async live => {
    let stopped = '';
    for (const item of live.data) {
      if (live.paused) break;
      if (item.status !== 'pending') continue;
      item.status = 'running'; item.message = ''; queue.save();
      try {
        const result = await api('specs-ai', 'POST', { action: 'suggest', id: item.id });
        if (!result.found) { item.status = 'notfound'; item.message = result.notes || ''; }
        else if (!result.added.length && !result.filled.length) item.status = 'nochange';
        else {
          await api(`products/${encodeURIComponent(item.id)}`, 'PATCH', { ...result.product, specs: result.specs });
          item.status = 'done'; item.message = `+${result.added.length} novas, ${result.filled.length} preenchidas`;
        }
      } catch (error) {
        const text = error instanceof Error ? error.message : 'Falha';
        item.status = 'error'; item.message = text;
        // Session, permission, quota or key problems would fail every other product too.
        if (error instanceof ApiError && [401, 403, 419, 429, 503].includes(error.status) || /cota|OPENAI_API_KEY|chave/i.test(text)) { item.status = 'pending'; item.message = ''; live.paused = true; stopped = text; }
      }
      queue.save();
    }
    if (stopped) notify.error(`Fila pausada: ${stopped}`); else notify.ok(live.paused ? 'Fila pausada e progresso salvo.' : 'Fila concluída.');
  });
  return <Collapse className="panel" defaultActiveKey={products.specs || items.length ? ['ia'] : []} items={[{
    key: 'ia', label: <span><RobotOutlined /> <strong>Completar fichas técnicas com IA</strong>{items.length > 0 && <Tag className="push" color={queue.running ? 'processing' : 'default'}>{items.length - count('pending', 'running')} de {items.length}</Tag>}</span>,
    children: <>
      <p className="lead">Monta uma fila com os produtos de ficha incompleta e pesquisa cada ficha oficial na web. Só acrescenta o que falta; nada que já está cadastrado é alterado. Mantenha esta aba aberta. Cada produto consome uma pesquisa da OpenAI.</p>
      <div className="form-grid four">
        <Field label="Categoria"><Select showSearch={{ optionFilterProp: 'label' }} value={category} onChange={setCategory} options={[{ value: '', label: 'Todas as categorias' }, ...refOptions(categories)]} /></Field>
        <Field label="Situação"><Select value={status} onChange={setStatus} options={[{ value: 'active', label: 'Somente publicados' }, { value: 'all', label: 'Publicados e fora da vitrine' }]} /></Field>
        <Field label="Até quantas especificações"><InputNumber min={0} max={200} value={maxSpecs} onChange={setMax} /></Field>
        <Field label="Limite de produtos"><InputNumber min={1} max={1000} value={limit} onChange={setLimit} /></Field>
      </div>
      <div className="actions">
        <Button loading={busy === 'build'} disabled={queue.running} onClick={() => run('build', build)}>Montar fila</Button>
        <Button type="primary" disabled={queue.running || !count('pending')} onClick={start}>Iniciar e salvar automaticamente</Button>
        <Button disabled={!queue.running || queue.paused} onClick={queue.pause}>Pausar após este produto</Button>
        {count('error') > 0 && <Button disabled={queue.running} onClick={() => { for (const item of items) if (item.status === 'error') { item.status = 'pending'; item.message = ''; } queue.save(); }}>Tentar novamente as falhas</Button>}
        {items.length > 0 && <Button disabled={queue.running} onClick={() => queue.set([])}>Limpar fila</Button>}
      </div>
      <QueueProgress done={items.length - count('pending', 'running')} total={items.length} running={queue.running}>{count('done')} salvos · {count('nochange', 'notfound')} sem alteração · {count('error')} falhas · {count('pending')} pendentes </QueueProgress>
      {items.length > 0 && <Table size="small" rowKey="id" dataSource={[...items]} pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }} scroll={{ x: 760 }} columns={[
        { title: 'Produto', render: (_, item) => <a href={productUrl(item.id)} target="_blank" rel="noopener">{item.name}</a> },
        { title: 'Antes', dataIndex: 'specCount', width: 80 },
        { title: 'Situação', render: (_, item) => <><Tag color={labels[item.status][1]}>{labels[item.status][0]}</Tag><small>{item.message}</small></> },
      ]} />}
    </>,
  }]} />;
}

const specOptions = [{ value: '', label: 'Todas as fichas técnicas' }, { value: '0', label: 'Sem ficha técnica' }, { value: '4', label: 'Ficha fraca (até 4)' }, { value: '8', label: 'Ficha incompleta (até 8)' }, { value: '15', label: 'Ficha básica (até 15)' }];
export default function Products({ page }: { page: PageData }) {
  const { products, categories } = page;
  const [query, setQuery] = useState<string>(products.query);
  const current = { q: products.query, status: products.status, category: products.category, fichas: products.specs };
  const open = (change: Partial<typeof current>, number = 1) => {
    const params = new URLSearchParams(Object.entries({ ...current, q: query, ...change }).filter(([, value]) => value) as [string, string][]);
    if (number > 1) params.set('page', String(number));
    void go('/painel/produtos' + (params.size ? `?${params}` : ''));
  };
  const filtered = Object.values(current).some(Boolean);
  return <>
    <PageHead title="Produtos" text={`${number(products.total)} produtos${filtered ? ' encontrados com estes filtros' : ' no catálogo'}`}>{can('products.create') && <GoButton type="primary" icon={<PlusOutlined />} href="/painel/produtos/novo">Novo produto</GoButton>}</PageHead>
    <Panel>
      <Form className="filters" onFinish={() => open({})}>
        <Input.Search aria-label="Buscar produto" placeholder="Nome do produto" allowClear maxLength={200} value={query} onChange={event => setQuery(event.target.value)} onSearch={q => open({ q })} />
        <Select aria-label="Situação" value={current.status} onChange={status => open({ status })} options={[{ value: '', label: 'Todas as situações' }, { value: 'active', label: 'Publicados' }, { value: 'draft', label: 'Fora da vitrine' }]} />
        <Select aria-label="Categoria" showSearch={{ optionFilterProp: 'label' }} value={current.category} onChange={category => open({ category })} options={[{ value: '', label: 'Todas as categorias' }, ...refOptions(categories)]} />
        <Select aria-label="Ficha técnica" value={current.fichas} onChange={fichas => open({ fichas })} options={specOptions} />
        {filtered && <Button type="link" onClick={() => void go('/painel/produtos')}>Limpar filtros</Button>}
      </Form>
      <Table rowKey="id" dataSource={products.rows} scroll={{ x: 760 }} locale={{ emptyText: 'Nenhum produto encontrado. Tente outro nome ou limpe os filtros.' }}
        pagination={{ current: products.page, total: products.total, pageSize: 25, showSizeChanger: false, onChange: number => open({ q: products.query }, number), showTotal: (total, [from, to]) => `${number(from)}–${number(to)} de ${number(total)}` }}
        columns={[
          { title: 'Produto', render: (_, row: any) => <span className="product-cell"><Thumb src={row.image} /><A href={productUrl(row.id)}>{row.name}</A></span> },
          { title: 'Categoria', dataIndex: 'category', render: value => refOptions(categories).find(option => option.value === value)?.label || value },
          { title: 'Situação', dataIndex: 'active', render: value => <Live active={value} /> },
          { title: 'Ficha', dataIndex: 'specs', render: value => <Tag color={value <= 4 ? 'error' : value <= 8 ? 'warning' : 'default'}>{value} espec.</Tag> },
          { title: 'Menor preço', align: 'right', dataIndex: 'cents', render: value => value ? <strong>{money(value / 100)}</strong> : <span className="muted">Sem preço</span> },
        ]} />
    </Panel>
    {can('products.edit') ? <SpecsBatch page={page} /> : <Alert type="info" showIcon title="Sua conta pode consultar o catálogo, sem alterar produtos." />}
  </>;
}
