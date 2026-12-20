import { Button, Input, Modal, Table } from 'antd';
import { useState } from 'react';
import { api, go, notify, plain, slugify, useAction, validSlug, type PageData } from '../core';
import { Field, PageHead, Panel } from '../ui';

/** Brands and stores share the same registry screen. */
export default function References({ page }: { page: PageData }) {
  const brands = page.view === 'marcas', noun = brands ? 'marca' : 'loja', blank = { name: '', slug: '', website: '' };
  const [term, setTerm] = useState(''), [creating, setCreating] = useState<typeof blank | null>(null), [busy, run] = useAction();
  const rows = (page.references || []).filter(item => plain(`${item.name} ${item.slug || item.id}`).includes(plain(term)));
  const create = async () => {
    const value = { name: creating!.name.trim(), slug: creating!.slug.trim(), website: creating!.website.trim() };
    if (!value.name || !validSlug(value.slug)) throw new Error('Informe o nome e um identificador com letras minúsculas, números e hífens.');
    await api('references', 'POST', { kind: brands ? 'brands' : 'stores', ...value });
    setCreating(null); notify.ok(`Cadastro de ${noun} concluído.`); await go(location.pathname, false);
  };
  return <>
    <PageHead title={page.title} text={brands ? 'Fabricantes usados nas fichas de produto.' : 'Lojas disponíveis para cadastrar ofertas.'}><Button type="primary" onClick={() => setCreating(blank)}>Nova {noun}</Button></PageHead>
    <Panel>
      <div className="filters"><Input.Search allowClear aria-label="Filtrar cadastros" placeholder="Filtrar por nome" value={term} onChange={event => setTerm(event.target.value)} /></div>
      <Table rowKey="id" size="middle" dataSource={rows} pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: 'Nenhum cadastro encontrado.' }} columns={[
        { title: 'Nome', render: (_, item) => <strong>{item.name || item.id}</strong> }, { title: 'Identificador', render: (_, item) => <code>{item.slug || item.id}</code> }]} />
    </Panel>
    <Modal open={!!creating} title={`Nova ${noun}`} okText="Cadastrar" cancelText="Cancelar" confirmLoading={busy === 'create'} onCancel={() => setCreating(null)} onOk={() => run('create', create)}>{creating && <div className="stack">
      <Field label="Nome" required><Input maxLength={120} value={creating.name} onChange={event => { const name = event.target.value; setCreating({ ...creating, name, slug: !creating.slug || creating.slug === slugify(creating.name) ? slugify(name) : creating.slug }); }} /></Field>
      <Field label="Identificador" required><Input maxLength={140} value={creating.slug} onChange={event => setCreating({ ...creating, slug: event.target.value })} /></Field>
      <Field label="Site (HTTPS)"><Input type="url" placeholder="https://" value={creating.website} onChange={event => setCreating({ ...creating, website: event.target.value })} /></Field></div>}</Modal>
  </>;
}
