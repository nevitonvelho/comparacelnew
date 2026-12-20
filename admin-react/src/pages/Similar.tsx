import { Alert, Button, Checkbox, Empty, Modal, Select, Segmented, Table, Tag } from 'antd';
import { useRef, useState } from 'react';
import { api, boot, can, failure, go, native, notify, number, productUrl, useAction, useLoad, useQueue, type PageData } from '../core';
import { Field, Loadable, PageHead, Panel, QueueProgress } from '../ui';

type Candidate = { id: string; name: string; decision?: { relation: string; reasons?: string[]; conflicts?: string[]; missing?: string[] } };
type Pair = { sourceId: string; sourceName: string; candidate: Candidate };
type Batch = { ids: string[]; offset: number; pairs: Pair[] };
const relations: Record<string, [string, string]> = { same: ['Mesmo produto', 'success'], similar: ['Similar', 'blue'], different: ['Produto diferente', 'default'] };
const pairKey = (pair: Pair) => [pair.sourceId, pair.candidate.id].sort().join('|');

function Pairs({ rows, onMerge, empty }: { rows: Pair[]; onMerge: (pair: Pair) => void; empty: string }) {
  return <Table rowKey={pairKey} size="middle" dataSource={rows} scroll={{ x: 760 }} pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: empty }} columns={[
    { title: 'Fichas', render: (_, pair) => <div className="wrap"><a href={productUrl(pair.sourceId)} target="_blank" rel="noopener">{pair.sourceName || pair.sourceId}</a><br /><a href={productUrl(pair.candidate.id)} target="_blank" rel="noopener">{pair.candidate.name}</a></div> },
    { title: 'Análise', render: (_, pair) => { const decision = pair.candidate.decision, label = relations[decision?.relation || '']; return <div className="wrap"><Tag color={label?.[1]}>{label?.[0] || 'Revisar identidade'}</Tag><small>{[...(decision?.reasons || []), ...(decision?.conflicts || []), ...(decision?.missing || [])].join(' · ')}</small></div>; } },
    { title: '', align: 'right', render: (_, pair) => pair.candidate.decision?.relation === 'same' && can('products.edit') && can('products.delete') && <Button onClick={() => onMerge(pair)}>Conferir união</Button> },
  ]} />;
}
/** Plain form post: the server checks the CSRF token, saves the decision and comes back to this page. */
function Review({ review }: { review: any }) {
  const [product, setProduct] = useState<string>(review.Candidates?.[0]?.product_id || ''), [confirmed, setConfirmed] = useState(false);
  return <article className="sub-card" data-review={review.ID}><h3>{review.Name}</h3><p className="muted">{review.Source} · {review.External} · {review.Score} pontos</p>
    <p>{review.Reasons?.map((reason: string) => <Tag key={reason}>{reason}</Tag>)}</p>{review.Unknown && <p>Dados desconhecidos: {review.Unknown}</p>}
    {can('import.manage') && review.Candidates?.length > 0 && <form method="post" action={`/painel/correspondencias/${review.ID}/aprovar`}>
      <input type="hidden" name="_token" value={document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')!.content} /><input type="hidden" name="product_id" value={product} />{confirmed && <input type="hidden" name="confirmed" value="1" />}
      <Field label="Produto existente"><Select value={product} onChange={setProduct} options={review.Candidates.map((item: any) => ({ value: item.product_id, label: `${item.name || item.product_id} · ${item.score} pontos` }))} /></Field>
      <Checkbox checked={confirmed} onChange={event => setConfirmed(event.target.checked)}>Conferi fabricante, modelo, cor, capacidade e voltagem. É o mesmo produto.</Checkbox>
      <div className="actions"><Button type="primary" htmlType="submit" disabled={!confirmed}>Confirmar correspondência</Button></div></form>}
  </article>;
}

export default function Similar({ page }: { page: PageData }) {
  const index = useLoad(() => api('catalog-search')), [busy, run] = useAction();
  const queue = useQueue<Batch>('comparacel-native-search', { ids: [], offset: 0, pairs: [] }, saved => saved && Array.isArray(saved.ids) && Array.isArray(saved.pairs) && Number.isInteger(saved.offset) ? saved : null);
  const [relation, setRelation] = useState('same'), [options, setOptions] = useState<{ value: string; label: string }[]>([]), [chosen, setChosen] = useState<{ value: string; label: string }>(), [found, setFound] = useState<Pair[] | null>(null);
  const [merge, setMerge] = useState<any>(null), [confirmed, setConfirmed] = useState(false), search = useRef(0), timer = useRef(0);
  const batch = queue.data, count = (kind: string) => batch.pairs.filter(pair => pair.candidate.decision?.relation === kind).length;
  const start = () => queue.start(async live => {
    if (!live.data.ids.length) {
      const ids: string[] = [];
      for (let number = 1; ; number++) { const result = await native('/modulos/produtos?page=' + number); ids.push(...result.data.map((item: { id: string }) => item.id)); if (number >= result.last_page) break; }
      live.data = { ...live.data, ids }; queue.save();
    }
    while (live.data.offset < live.data.ids.length && !live.paused) {
      const { ids, offset, pairs } = live.data;
      const result = await api('catalog-search', 'POST', { action: 'batch', productIds: ids.slice(offset, offset + 10) });
      const all = new Map(pairs.map(pair => [pairKey(pair), pair]));
      for (const item of result.results || []) for (const candidate of item.candidates || []) { const pair = { sourceId: item.id, sourceName: item.name, candidate }; if (!all.has(pairKey(pair))) all.set(pairKey(pair), pair); }
      live.data = { ids, offset: Math.min(offset + 10, ids.length), pairs: [...all.values()] }; queue.save();
    }
    notify.ok(live.paused ? 'Análise pausada e progresso salvo.' : 'Análise concluída. As fichas continuam separadas até uma união conferida.');
  }).catch(failure);
  const lookup = (term: string) => {
    clearTimeout(timer.current); const mine = ++search.current;
    if (term.trim().length < 2) return setOptions([]);
    timer.current = window.setTimeout(() => void native('/modulos/produtos?q=' + encodeURIComponent(term.trim())).then(result => { if (mine === search.current) setOptions(result.data.map((item: any) => ({ value: item.id, label: item.name }))); }, () => notify.error('Não foi possível consultar o catálogo.')), 300);
  };
  const candidates = async () => {
    const data = await api('catalog-search', 'POST', { action: 'candidates', productId: chosen!.value });
    if (!data.available) throw new Error('Motor de busca indisponível.');
    setFound(data.candidates.map((candidate: Candidate) => ({ sourceId: chosen!.value, sourceName: chosen!.label, candidate })));
  };
  const preview = (pair: Pair) => run('preview', async () => { setMerge(await api('catalog-search', 'POST', { action: 'preview', productId: pair.sourceId, targetId: pair.candidate.id })); setConfirmed(false); });
  const unite = async () => {
    const { sourceId, targetId, sourceRevision, targetRevision } = merge, gone = [sourceId, targetId];
    await api('catalog-search', 'POST', { action: 'merge', sourceId, targetId, sourceRevision, targetRevision, confirmed: true });
    queue.set({ ...queue.live.data, pairs: queue.live.data.pairs.filter(pair => !gone.includes(pair.sourceId) && !gone.includes(pair.candidate.id)) });
    setMerge(null); setFound(null); void index.reload(); notify.ok('Fichas unidas. Ofertas, histórico e redirecionamentos preservados.');
  };
  const act = (action: 'sync' | 'rebuild') => run(action, async () => { await api('catalog-search', 'POST', { action }); await index.reload(); notify.ok('Índice de busca atualizado.'); });
  const reviews = page.reviews;
  return <>
    <PageHead title={page.title} text="Encontre fichas repetidas e parecidas. Similares servem para comparação; a união exige o mesmo produto e preserva ofertas, histórico e endereços.">
      {boot.role === 'administrator' && <><Button loading={busy === 'sync'} onClick={() => act('sync')}>Sincronizar alterações</Button><Button loading={busy === 'rebuild'} onClick={() => act('rebuild')}>Recriar índice de busca</Button></>}</PageHead>
    <Loadable state={index}>{index.data && !index.data.ready && <Alert className="status" type="warning" showIcon title={index.data.configured ? 'Índice indisponível. Nenhuma união será feita.' : 'Motor de busca não configurado.'} />}</Loadable>
    {reviews && <Panel title={`Ofertas pendentes de correspondência${reviews.Items.length ? '' : ' (0)'}`} text="Os pontos resumem evidências técnicas. Não representam porcentagem de confiança.">
      {reviews.Items.length ? reviews.Items.map((review: any) => <Review key={review.ID} review={review} />) : <p className="muted">Nenhuma oferta pendente.</p>}
      {reviews.Last > 1 && <div className="actions"><Button disabled={!reviews.Previous} onClick={() => void go(reviews.Previous)}>Anterior</Button><span>Página {reviews.Page} de {reviews.Last}</span><Button disabled={!reviews.Next} onClick={() => void go(reviews.Next)}>Próxima</Button></div>}</Panel>}
    <Panel title="Analisar o catálogo inteiro" extra={index.data?.ready && <small className="muted">{number(index.data.indexed)} produtos no índice</small>} text="A análise percorre o catálogo em lotes de 10 e salva o progresso neste navegador.">
      <div className="actions"><Button type="primary" disabled={queue.running} onClick={start}>{batch.offset > 0 && batch.offset < batch.ids.length ? 'Continuar análise' : 'Iniciar análise'}</Button><Button disabled={!queue.running || queue.paused} onClick={queue.pause}>Pausar</Button>{batch.ids.length > 0 && <Button disabled={queue.running} onClick={() => queue.set({ ids: [], offset: 0, pairs: [] })}>Reiniciar análise</Button>}</div>
      <QueueProgress done={batch.offset} total={batch.ids.length} running={queue.running}>{batch.offset}/{batch.ids.length} produtos analisados </QueueProgress>
      {batch.ids.length > 0 && <><Segmented value={relation} onChange={setRelation} options={[{ value: 'same', label: `Duplicados (${count('same')})` }, { value: 'similar', label: `Similares (${count('similar')})` }, { value: 'all', label: `Todos (${batch.pairs.length})` }]} />
        <Pairs rows={batch.pairs.filter(pair => relation === 'all' || pair.candidate.decision?.relation === relation)} onMerge={preview} empty="Nenhum par nesta classificação." /></>}
    </Panel>
    <Panel title="Analisar um produto">
      <div className="filters"><Select className="grow" aria-label="Produto para analisar" placeholder="Digite o nome do produto" labelInValue value={chosen} onChange={value => { setChosen(value as typeof chosen); setFound(null); }} options={options} showSearch={{ filterOption: false, onSearch: lookup }} notFoundContent="Digite ao menos duas letras do nome." /><Button type="primary" disabled={!chosen} loading={busy === 'candidates'} onClick={() => run('candidates', candidates)}>Encontrar fichas relacionadas</Button></div>
      {found && (found.length ? <Pairs rows={found} onMerge={preview} empty="" /> : <Empty description="Nenhum candidato encontrado." />)}
    </Panel>
    <Modal open={!!merge} title="Conferir união" okText="Unir fichas conferidas" cancelText="Cancelar" okButtonProps={{ disabled: !confirmed || !merge?.canMerge }} confirmLoading={busy === 'merge'} onCancel={() => setMerge(null)} onOk={() => run('merge', unite)}>{merge && <div className="stack">
      <p>Permanece: <strong>{merge.targetName}</strong></p><p>Será arquivada: <strong>{merge.sourceName}</strong></p>
      <p>{merge.sourceOffers} ofertas na origem · {merge.targetOffers} no destino. Histórico e URLs serão preservados.</p>
      {merge.specConflicts?.length > 0 && <Alert type="warning" showIcon title="Divergências técnicas" description={`${merge.specConflicts.join(', ')}. Valores do destino serão mantidos.`} />}
      {!merge.canMerge && <Alert type="error" showIcon title="Estas fichas não podem ser unidas: a identidade não foi comprovada." />}
      <Checkbox checked={confirmed} onChange={event => setConfirmed(event.target.checked)}>Conferi modelo, capacidade, cor, voltagem e divergências. São o mesmo produto.</Checkbox></div>}</Modal>
  </>;
}
