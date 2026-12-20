import { Button, Input, InputNumber, Modal, Switch, Table } from 'antd';
import { useState } from 'react';
import { api, go, notify, releaseGuards, slugify, useAction, useGuard, validSlug, type PageData } from '../core';
import { Field, PageHead, Panel } from '../ui';

export default function Categories({ page }: { page: PageData }) {
  const [rows, setRows] = useState(() => (page.references || []).map(item => ({ id: item.slug || item.id, name: item.name || item.id, showOnHome: item.showOnHome ?? true, order: item.homeOrder ?? 100, representativeProductId: item.representativeProductId || '' })));
  const [limit, setLimit] = useState(Number(page.homeLimit ?? 12)), [dirty, setDirty] = useState(false), [creating, setCreating] = useState<{ name: string; slug: string } | null>(null), [busy, run] = useAction();
  useGuard(dirty, 'A vitrine da home tem alterações não salvas.');
  const change = (id: string, value: object) => { setRows(old => old.map(row => row.id === id ? { ...row, ...value } : row)); setDirty(true); };
  const save = async () => {
    await api('categories', 'POST', { categories: rows.map(({ name: _, ...row }) => ({ ...row, representativeProductId: row.representativeProductId.trim() })), homeLimit: limit });
    setDirty(false); notify.ok('Categorias e home atualizadas.');
  };
  const create = async () => {
    const value = { name: creating!.name.trim(), slug: creating!.slug.trim() };
    if (!value.name || !validSlug(value.slug)) throw new Error('Informe o nome e uma URL com letras minúsculas, números e hífens.');
    await api('categories', 'POST', value);
    setCreating(null); releaseGuards(); notify.ok('Categoria cadastrada.'); await go('/painel/categorias', false);
  };
  return <>
    <PageHead title="Categorias e home" text="Escolha o que aparece na página inicial e em que ordem."><Button type="primary" onClick={() => setCreating({ name: '', slug: '' })}>Nova categoria</Button></PageHead>
    <Panel title="Vitrine da home">
      <div className="form-grid narrow"><Field label="Categorias na home" hint="Máximo exibido na página inicial."><InputNumber name="homeLimit" min={0} max={100} value={limit} onChange={value => { setLimit(value ?? 0); setDirty(true); }} /></Field></div>
      <Table rowKey="id" size="small" dataSource={rows} pagination={false} scroll={{ x: 680 }} onRow={row => ({ 'data-category': row.id }) as object} columns={[
        { title: 'Categoria', render: (_, row) => <><strong>{row.name}</strong><br /><small>{row.id}</small></> },
        { title: 'Na home', width: 100, render: (_, row) => <Switch checked={row.showOnHome} onChange={showOnHome => change(row.id, { showOnHome })} aria-label={`Mostrar ${row.name} na home`} /> },
        { title: 'Ordem', width: 120, render: (_, row) => <InputNumber min={0} max={999} value={row.order} onChange={order => change(row.id, { order: order ?? 0 })} aria-label={`Ordem de ${row.name}`} /> },
        { title: 'Produto que representa', render: (_, row) => <Input value={row.representativeProductId} placeholder="Identificador do produto (opcional)" onChange={event => change(row.id, { representativeProductId: event.target.value })} aria-label={`Produto que representa ${row.name}`} /> },
      ]} />
      <div className="save-bar"><span role="status">{dirty ? 'Há alterações não salvas.' : 'Tudo salvo.'}</span><Button type="primary" loading={busy === 'save'} onClick={() => run('save', save)}>Salvar categorias da home</Button></div>
    </Panel>
    <Modal open={!!creating} title="Nova categoria" okText="Cadastrar categoria" cancelText="Cancelar" confirmLoading={busy === 'create'} onCancel={() => setCreating(null)} onOk={() => run('create', create)}>{creating && <div className="stack">
      <Field label="Nome" required><Input maxLength={120} value={creating.name} onChange={event => { const name = event.target.value; setCreating({ name, slug: !creating.slug || creating.slug === slugify(creating.name) ? slugify(name) : creating.slug }); }} /></Field>
      <Field label="URL" required hint={`comparacel.com.br/categoria/${creating.slug || '…'}`}><Input maxLength={140} value={creating.slug} onChange={event => setCreating({ ...creating, slug: event.target.value })} /></Field></div>}</Modal>
  </>;
}
