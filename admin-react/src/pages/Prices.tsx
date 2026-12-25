import { ExportOutlined } from '@ant-design/icons';
import { Button, Input, Select, Table, Tag } from 'antd';
import { useMemo, useState } from 'react';
import { api, can, money, native, notify, number, plain, productUrl, sleep, useLoad, useQueue, when } from '../core';
import { A, Loadable, PageHead, Panel, QueueProgress } from '../ui';

type PriceOffer = { id: string; storeName: string; url: string; price: number | null; priceUpdatedAt: any; available: boolean };
type PriceProduct = { id: string; name: string; offers: PriceOffer[] };
type Job = { queue: { productId: string; offerId: string; name: string }[]; offset: number };
const checkedAt = ({ priceUpdatedAt: value }: PriceOffer) => Date.parse(typeof value === 'string' ? value : value?.__comparacel_timestamp) || 0;
const oldest = (product: PriceProduct) => product.offers.length ? Math.min(...product.offers.map(checkedAt)) : 0;

export default function Prices() {
  const state = useLoad(async () => (await native('/precos-dados')).products as PriceProduct[]);
  const [term, setTerm] = useState(''), [filter, setFilter] = useState('due'), [days, setDays] = useState(7), [log, setLog] = useState<{ key: number; text: string; failed?: boolean }[]>([]);
  const job = useQueue<Job>('comparacel-native-prices', { queue: [], offset: 0 }, saved => Array.isArray(saved?.queue) && Number.isInteger(saved.offset) ? saved : null);
  const products = useMemo(() => {
    const cutoff = Date.now() - days * 864e5;
    return (state.data || []).filter(product => {
      const { offers } = product, at = oldest(product);
      return plain(product.name).includes(plain(term)) && (filter === 'all' || filter === 'due' && (!offers.length || at < cutoff) || filter === 'never' && offers.some(offer => !checkedAt(offer)) || filter === 'recent' && offers.length > 0 && at >= cutoff || filter === 'no-offers' && !offers.length);
    }).sort((a, b) => Math.min(...a.offers.map(checkedAt), Date.now()) - Math.min(...b.offers.map(checkedAt), Date.now()));
  }, [state.data, term, filter, days]);
  const process = () => job.start(async live => {
    setLog([]);
    while (live.data.offset < live.data.queue.length && !live.paused) {
      const item = live.data.queue[live.data.offset];
      let entry;
      try { const result = await api(`products/${encodeURIComponent(item.productId)}/price`, 'POST', { offerId: item.offerId }); entry = { text: `${item.name}: ${result.message || (result.changed ? 'Preço atualizado' : 'Oferta conferida')}` }; }
      catch (error) { entry = { text: `${item.name}: ${(error as Error).message}`, failed: true }; }
      live.data.offset++; job.save();
      setLog(old => [{ key: live.data.offset, ...entry }, ...old].slice(0, 25));
      // The price API accepts one request every four seconds.
      if (live.data.offset < live.data.queue.length && !live.paused) await sleep(4300);
    }
    await state.reload();
    notify.ok(live.paused ? 'Atualização pausada e progresso salvo.' : 'Fila de atualização concluída.');
  });
  const startFiltered = () => {
    job.set({ queue: products.flatMap(product => product.offers.map(offer => ({ productId: product.id, offerId: offer.id, name: product.name }))).slice(0, 500), offset: 0 });
    void process();
  };
  const { queue, offset } = job.data, pending = queue.length - offset;
  return <>
    <PageHead title="Preços para conferir" text="Priorize as ofertas há mais tempo sem conferência. A extensão faz a atualização completa das lojas; esta consulta atende Amazon, Mercado Livre e Shopee e mantém o último preço se falhar." />
    {can('products.edit') && <Panel title="Atualizar preços" text="Confere uma oferta por vez, até 500 por fila, com esta aba aberta.">
      <div className="actions">
        <Button type="primary" disabled={job.running || !products.some(product => product.offers.length)} onClick={startFiltered}>Atualizar lista filtrada</Button>
        <Button disabled={job.running || pending <= 0} onClick={process}>Continuar fila salva{pending > 0 && !job.running ? ` (${number(pending)})` : ''}</Button>
        <Button disabled={!job.running || job.paused} onClick={job.pause}>Pausar após a oferta atual</Button>
      </div>
      <QueueProgress done={offset} total={queue.length} running={job.running}>{offset}/{queue.length} ofertas conferidas </QueueProgress>
      {log.length > 0 && <ul className="log">{log.map(entry => <li key={entry.key} className={entry.failed ? 'failed' : ''}>{entry.text}</li>)}</ul>}
    </Panel>}
    <Panel>
      <div className="filters">
        <Input.Search allowClear aria-label="Buscar produto" placeholder="Nome do produto" value={term} onChange={event => setTerm(event.target.value)} />
        <Select aria-label="Situação dos preços" value={filter} onChange={setFilter} options={[{ value: 'due', label: 'Precisam de atualização' }, { value: 'never', label: 'Sem conferência registrada' }, { value: 'recent', label: 'Conferidos recentemente' }, { value: 'no-offers', label: 'Sem ofertas' }, { value: 'all', label: 'Todos' }]} />
        <Select aria-label="Prazo para conferir" value={days} onChange={setDays} options={[1, 3, 7, 14, 30].map(value => ({ value, label: `Prazo: ${value} ${value === 1 ? 'dia' : 'dias'}` }))} />
      </div>
      <Loadable state={state}>
        <Table rowKey="id" dataSource={products} scroll={{ x: 760 }} pagination={{ pageSize: 30, showSizeChanger: false, showTotal: total => `${number(total)} produtos` }} locale={{ emptyText: 'Nenhum produto nesta situação.' }} columns={[
          { title: 'Produto', render: (_, product) => <div className="wrap"><A href={productUrl(product.id)}>{product.name}</A></div> },
          { title: 'Ofertas', render: (_, product) => product.offers.length ? <ul className="offers">{product.offers.map(offer => { const at = checkedAt(offer); return <li key={offer.id}>
            <span>{offer.storeName}</span><strong>{money(offer.price)}</strong>{at ? <small>conferido em {when(at)}</small> : <Tag color="warning">Sem conferência</Tag>}
            {/^https?:\/\//.test(offer.url) && <a href={offer.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir anúncio: ${offer.storeName}`}><ExportOutlined /></a>}</li>; })}</ul> : <span className="muted">Sem ofertas</span> },
        ]} />
      </Loadable>
    </Panel>
  </>;
}
