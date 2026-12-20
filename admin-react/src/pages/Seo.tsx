import { ExportOutlined, PlusOutlined, RobotOutlined } from '@ant-design/icons';
import { Alert, Button, Drawer, Empty, Input, Progress, Select, Skeleton, Table, Tabs, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { api, boot, lines, notify, number, plain, useAction, useGuard, useLoad, useQueue, when } from '../core';
import { Field, Loadable, PageHead, Panel, QueueProgress, Stat, Thumb } from '../ui';

type SeoItem = { path: string; name: string; kind: string; score: number; active: boolean; performance: string; issues: string[]; current: { clicks: number; impressions: number; ctr: number; position: number } | null; products: { imageUrl: string | null }[] };
type Job = { path: string; name: string; status: 'pending' | 'running' | 'done' | 'error'; message?: string };
const tone = (score: number) => score >= 75 ? '#0c7d57' : score >= 60 ? '#a35b00' : '#b3261e';
const checks: Record<string, [string, string]> = { pass: ['Certo', 'success'], issue: ['Ajustar', 'error'], unknown: ['A conferir', 'default'] };

function Editor({ path, onClose, onSaved }: { path: string; onClose: () => void; onSaved: () => void }) {
  const [detail, setDetail] = useState<any>(null), [fields, setFields] = useState<any>(null), [tab, setTab] = useState('campos'), [audit, setAudit] = useState<any[] | null>(null), [dirty, setDirty] = useState(false), [busy, run] = useAction();
  useGuard(dirty, 'As alterações de SEO ainda não foram salvas.');
  const form = (value: any) => ({ ...value, focusKeyword: value.focusKeyword || '', tags: (value.tags || []).join('\n'), imageAlts: (value.imageAlts || []).join('\n'), sections: value.sections || [], internalLinks: value.internalLinks || [] });
  const load = async () => { const result = await api('seo/page?' + new URLSearchParams({ path })); setDetail(result); setFields(form(result.page.fields)); setDirty(false); };
  useEffect(() => { void run('load', load); }, [path]);
  const set = (change: any) => { setFields((old: any) => ({ ...old, ...change })); setDirty(true); };
  const target = detail && { path: detail.page.path, fingerprint: detail.page.fingerprint };
  const save = async () => {
    const alts = fields.imageAlts.split(/\r?\n/);
    await api('seo/page', 'PATCH', { ...target, fields: { ...detail.page.fields, ...fields, tags: lines(fields.tags), imageAlts: detail.page.products.map((_: unknown, index: number) => alts[index]?.trim() || '') } });
    await load(); onSaved(); notify.ok('SEO salvo e página atualizada.');
  };
  const close = async () => { if (!dirty || await notify.confirm({ title: 'Descartar alterações?', content: 'As alterações de SEO desta página ainda não foram salvas.', ok: 'Descartar', danger: true })) onClose(); };
  const rows = (key: 'sections' | 'internalLinks', blank: any, render: (item: any, change: (value: any) => void) => React.ReactNode, add: string) => <>
    {fields[key].map((item: any, index: number) => <div className="sub-card" key={index}>{render(item, value => set({ [key]: fields[key].map((old: any, i: number) => i === index ? { ...old, ...value } : old) }))}<Button size="small" type="text" danger onClick={() => set({ [key]: fields[key].filter((_: unknown, i: number) => i !== index) })}>Remover</Button></div>)}
    <Button icon={<PlusOutlined />} onClick={() => set({ [key]: [...fields[key], blank] })}>{add}</Button></>;
  return <Drawer open size={820} onClose={close} title={detail?.page.name || 'Revisar SEO'} extra={<Button type="primary" disabled={!fields} loading={busy === 'save'} onClick={() => run('save', save)}>Salvar SEO</Button>}>
    {!fields ? busy ? <Skeleton active /> : <Empty description="Não foi possível abrir esta página." /> : <>
      <div className="seo-head"><Progress type="circle" size={64} percent={detail.page.score} strokeColor={tone(detail.page.score)} format={value => value} /><div><strong>{detail.page.performance}</strong><br /><a href={boot.site + detail.page.path} target="_blank" rel="noopener">{detail.page.path} <ExportOutlined /></a></div></div>
      <div className="actions">
        <Button icon={<RobotOutlined />} loading={busy === 'generate'} onClick={() => run('generate', async () => { const result = await api('seo/generate', 'POST', target); setFields(form(result.fields)); setDirty(true); setTab('campos'); notify.ok(result.warning || 'Sugestão gerada. Revise e salve para aplicar.'); })}>Gerar sugestão com IA</Button>
        <Button loading={busy === 'audit'} onClick={() => run('audit', async () => { setAudit((await api('seo/audit', 'POST', { path })).checks || []); setTab('auditoria'); })}>Auditar página</Button>
        <Button loading={busy === 'optimize'} onClick={() => run('optimize', async () => { const result = await api('seo/optimize', 'POST', target); await load(); onSaved(); notify.ok(result.message || 'SEO otimizado e salvo.'); })}>Otimizar e salvar com IA</Button>
      </div>
      <Tabs activeKey={tab} onChange={setTab} items={[
        { key: 'campos', label: 'Campos', children: <div className="stack">
          <Field label="Título SEO"><Input showCount maxLength={70} value={fields.title} onChange={event => set({ title: event.target.value })} /></Field>
          <Field label="Metadescrição"><Input.TextArea showCount rows={3} maxLength={160} value={fields.metaDescription} onChange={event => set({ metaDescription: event.target.value })} /></Field>
          <Field label="Palavra-chave principal"><Input maxLength={120} value={fields.focusKeyword} onChange={event => set({ focusKeyword: event.target.value })} /></Field>
          <Field label="Descrição / conteúdo"><Input.TextArea autoSize={{ minRows: 5, maxRows: 14 }} maxLength={12000} value={fields.description} onChange={event => set({ description: event.target.value })} /></Field>
          <div className="form-grid two"><Field label="Temas" hint="Um por linha, até 8."><Input.TextArea rows={4} value={fields.tags} onChange={event => set({ tags: event.target.value })} /></Field>
            <Field label="Textos alternativos de imagens" hint="Um por linha, na ordem dos produtos."><Input.TextArea rows={4} value={fields.imageAlts} onChange={event => set({ imageAlts: event.target.value })} /></Field></div>
          <h3>Seções editoriais</h3>{rows('sections', { heading: '', body: '' }, (item, change) => <><Field label="Título"><Input value={item.heading} onChange={event => change({ heading: event.target.value })} /></Field><Field label="Conteúdo"><Input.TextArea autoSize={{ minRows: 3 }} value={item.body} onChange={event => change({ body: event.target.value })} /></Field></>, 'Adicionar seção')}
          <h3>Links internos</h3>{rows('internalLinks', { label: '', path: '' }, (item, change) => <div className="form-grid two"><Field label="Texto"><Input value={item.label} onChange={event => change({ label: event.target.value })} /></Field><Field label="Caminho interno"><Input placeholder="/categoria/…" value={item.path} onChange={event => change({ path: event.target.value })} /></Field></div>, 'Adicionar link')}
        </div> },
        { key: 'auditoria', label: 'Auditoria', children: audit ? <ul className="checks">{audit.map((check, index) => <li key={index}><Tag color={checks[check.status]?.[1]}>{checks[check.status]?.[0] || check.status}</Tag><div><strong>{check.label}</strong><p>{check.evidence}</p>{check.status !== 'pass' && <p className="muted">{check.correction}</p>}</div></li>)}</ul> : <Empty description="Clique em Auditar página para conferir esta página." /> },
        { key: 'buscas', label: 'Buscas e histórico', children: <div className="stack">
          {detail.queryWarning && <Alert type="warning" showIcon title={detail.queryWarning} />}
          <Table size="small" rowKey={(row: any) => row.keys.join()} dataSource={detail.queries || []} pagination={{ pageSize: 10, hideOnSinglePage: true }} locale={{ emptyText: 'Sem buscas registradas para esta página.' }} columns={[{ title: 'Busca no Google', render: (_, row: any) => row.keys.join(' · ') }, { title: 'Cliques', dataIndex: 'clicks', align: 'right', render: number }, { title: 'Impressões', dataIndex: 'impressions', align: 'right', render: number }]} />
          <h3>Alterações</h3>{detail.history?.length ? <ul className="log">{detail.history.map((row: any) => <li key={row.id || row.at}>{when(row.at)} · {row.email}</li>)}</ul> : <p className="muted">Nenhuma alteração registrada.</p>}</div> },
      ]} /></>}
  </Drawer>;
}

export default function Seo() {
  const state = useLoad(() => api('seo')), report = state.data;
  const [term, setTerm] = useState(''), [kind, setKind] = useState('all'), [priority, setPriority] = useState('all'), [open, setOpen] = useState(''), [busy, run] = useAction();
  const queue = useQueue<Job[]>('comparacel-native-seo', [], saved => Array.isArray(saved) ? saved.map(item => ({ ...item, status: item.status === 'running' ? 'pending' : item.status })) : null);
  const items: SeoItem[] = (report?.pages || []).filter((page: SeoItem) => plain(`${page.name} ${page.path}`).includes(plain(term)) && (kind === 'all' || page.kind === kind)
    && (priority === 'all' || priority === 'content' && page.score < 75 || priority === 'opportunity' && page.performance === 'Oportunidade de melhoria' || priority === 'good' && page.performance === 'Bom desempenho' || priority === 'no-data' && !page.current));
  const count = (status: Job['status']) => queue.data.filter(item => item.status === status).length;
  const total = (key: 'clicks' | 'impressions') => (report?.pages || []).reduce((sum: number, page: SeoItem) => sum + (page.current?.[key] || 0), 0);
  const start = () => {
    if (!report?.aiConfigured) return notify.error('Configure a IA antes de iniciar.');
    if (!count('pending')) queue.set(items.filter(page => page.active).map(page => ({ path: page.path, name: page.name, status: 'pending' })));
    void queue.start(async live => {
      for (const item of live.data) {
        if (live.paused) break;
        if (item.status !== 'pending') continue;
        item.status = 'running'; queue.save();
        try {
          const detail = await api('seo/page?' + new URLSearchParams({ path: item.path, compact: '1' }));
          const result = await api('seo/optimize', 'POST', { path: item.path, fingerprint: detail.page.fingerprint });
          item.status = 'done'; item.message = result.message || 'Salvo';
        } catch (error) { item.status = 'error'; item.message = (error as Error).message; }
        queue.save();
      }
      await state.reload();
      notify.ok(live.paused ? 'Otimização pausada e progresso salvo.' : 'Otimização em lote concluída.');
    });
  };
  const administrator = boot.role === 'administrator';
  return <>
    <PageHead title="SEO e desempenho" text="Como suas páginas aparecem no Google e o que melhorar primeiro.">{administrator && <Button href={`${boot.site}/painel/seo/conectar`}>Autorizar Search Console</Button>}<Button loading={state.loading && !!report} onClick={state.reload}>Recarregar relatório</Button><Button type="primary" loading={busy === 'sync'} onClick={() => run('sync', async () => { await api('seo', 'POST', {}); await state.reload(); notify.ok('Dados do Google atualizados.'); })}>Atualizar dados do Google</Button></PageHead>
    <Loadable state={state}>{report && <>
      <Alert className="status" showIcon type={report.connection.connected ? 'success' : 'warning'} title={report.connection.connected ? 'Search Console conectado' : 'Search Console não conectado'}
        description={<div className="stack"><p>{[report.connection.reason, report.snapshot && `Dados de ${report.snapshot.startDate?.split('-').reverse().join('/')} a ${report.snapshot.endDate?.split('-').reverse().join('/')}, buscados em ${when(report.snapshot.fetchedAt)}.`, report.aiConfigured ? '' : 'IA não configurada.'].filter(Boolean).join(' ')}</p>{administrator && <div className="actions">{report.connection.connected && <Button size="small" danger loading={busy === 'off'} onClick={() => run('off', async () => { if (!await notify.confirm({ title: 'Desconectar o Search Console?', content: 'Os dados do Google deixam de ser atualizados até você autorizar de novo.', ok: 'Desconectar', danger: true })) return; await api('seo/oauth', 'DELETE', {}); await state.reload(); notify.ok('Search Console desconectado.'); })}>Desconectar</Button>}</div>}</div>} />
      <div className="stats"><Stat label="Cliques no Google" value={number(total('clicks'))} /><Stat label="Impressões" value={number(total('impressions'))} /><Stat label="Páginas analisadas" value={number(report.pages.length)} /><Stat label="Conteúdo a melhorar" value={number(report.pages.filter((page: SeoItem) => page.score < 75).length)} hint="Nota abaixo de 75" /></div>
      <Panel>
        <div className="filters">
          <Input.Search allowClear aria-label="Filtrar páginas" placeholder="Produto ou caminho" value={term} onChange={event => setTerm(event.target.value)} />
          <Select aria-label="Tipo" value={kind} onChange={setKind} options={[{ value: 'all', label: 'Produtos e comparações' }, { value: 'product', label: 'Produtos' }, { value: 'comparison', label: 'Comparações' }]} />
          <Select aria-label="Prioridade" value={priority} onChange={setPriority} options={[{ value: 'all', label: 'Todas as prioridades' }, { value: 'content', label: 'Conteúdo a melhorar' }, { value: 'opportunity', label: 'Oportunidade no Google' }, { value: 'good', label: 'Bom desempenho' }, { value: 'no-data', label: 'Sem dados' }]} />
        </div>
        <Table rowKey="path" dataSource={items} scroll={{ x: 760 }} pagination={{ pageSize: 25, showSizeChanger: false, showTotal: value => `${number(value)} páginas` }} locale={{ emptyText: 'Nenhuma página com estes filtros.' }} columns={[
          { title: 'Página', render: (_, page) => <span className="product-cell"><Thumb src={page.products?.[0]?.imageUrl} size={40} /><span className="wrap"><strong>{page.name}</strong><small>{page.path}</small></span></span> },
          { title: 'Nota', dataIndex: 'score', sorter: (a, b) => a.score - b.score, render: value => <strong style={{ color: tone(value) }}>{value}</strong> },
          { title: 'Desempenho', dataIndex: 'performance', render: value => <Tag color={value === 'Bom desempenho' ? 'success' : value === 'Oportunidade de melhoria' ? 'warning' : 'default'}>{value}</Tag> },
          { title: 'Cliques', align: 'right', sorter: (a, b) => (a.current?.clicks || 0) - (b.current?.clicks || 0), render: (_, page) => number(page.current?.clicks) },
          { title: 'Impressões', align: 'right', sorter: (a, b) => (a.current?.impressions || 0) - (b.current?.impressions || 0), render: (_, page) => number(page.current?.impressions) },
          { title: '', align: 'right', render: (_, page) => <Button onClick={() => setOpen(page.path)} aria-label={`Revisar SEO de ${page.name}`}>Revisar SEO</Button> },
        ]} />
      </Panel>
      <Panel title="Otimização em lote" text="A IA reescreve e salva uma página por vez, seguindo os filtros acima. Mantenha esta aba aberta.">
        <div className="actions"><Button type="primary" disabled={queue.running} onClick={start}>{count('pending') ? `Continuar fila (${count('pending')})` : `Otimizar ${number(items.filter(page => page.active).length)} páginas filtradas`}</Button><Button disabled={!queue.running || queue.paused} onClick={queue.pause}>Pausar após a página atual</Button>{queue.data.length > 0 && <Button disabled={queue.running} onClick={() => queue.set([])}>Limpar fila</Button>}</div>
        <QueueProgress done={count('done') + count('error')} total={queue.data.length} running={queue.running}>{count('done') + count('error')}/{queue.data.length} páginas · {count('done')} otimizadas · {count('error')} falhas </QueueProgress>
        {count('error') > 0 && <ul className="log">{queue.data.filter(item => item.status === 'error').slice(0, 20).map(item => <li className="failed" key={item.path}>{item.name}: {item.message}</li>)}</ul>}
      </Panel>
    </>}</Loadable>
    {open && <Editor key={open} path={open} onClose={() => setOpen('')} onSaved={state.reload} />}
  </>;
}
