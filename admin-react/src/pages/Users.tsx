import { Alert, Button, Checkbox, Drawer, Input, Radio, Table, Tag } from 'antd';
import { useState } from 'react';
import { api, boot, notify, plain, useAction, useLoad, when } from '../core';
import { Loadable, PageHead, Panel } from '../ui';

type User = { uid: string; name: string; email: string; owner: boolean; role: string; permissions: string[]; lastSignIn: string };
const roles: Record<string, [string, string]> = { administrator: ['Administrador', 'blue'], employee: ['Funcionário', 'green'], user: ['Usuário', 'default'] };
const permissions = [
  ['Catálogo', { 'products.view': 'Ver produtos', 'products.create': 'Cadastrar produtos', 'products.edit': 'Editar produtos e ofertas', 'products.delete': 'Excluir produtos', 'import.manage': 'Importar e usar extensão' }],
  ['Conteúdo', { 'blog.manage': 'Blog e Web Stories', 'seo.manage': 'SEO' }],
  ['Organização', { 'categories.manage': 'Categorias', 'brands.manage': 'Marcas', 'stores.manage': 'Lojas', 'audit.view': 'Histórico de atividade' }],
] as const;
export default function Users() {
  const state = useLoad(async () => (await api('users')).users as User[]);
  const [term, setTerm] = useState(''), [staff, setStaff] = useState(false), [editing, setEditing] = useState<User | null>(null), [busy, run] = useAction();
  const save = async () => {
    await api('users', 'PATCH', { uid: editing!.uid, role: editing!.role, permissions: editing!.permissions });
    setEditing(null); notify.ok('Acesso atualizado. As novas permissões já estão em vigor.'); await state.reload();
  };
  const rows = (state.data || []).filter(user => plain(`${user.name} ${user.email}`).includes(plain(term)) && (!staff || user.role !== 'user'));
  const toggle = (permission: string, on: boolean) => setEditing(old => old && { ...old, permissions: on ? [...old.permissions, permission] : old.permissions.filter(item => item !== permission) });
  return <>
    <PageHead title="Usuários e acessos" text="Somente administradores alteram acessos. Contas proprietárias são definidas na configuração do servidor." />
    <Panel>
      <div className="filters"><Input.Search allowClear aria-label="Buscar usuário" placeholder="Nome ou e-mail" value={term} onChange={event => setTerm(event.target.value)} /><Checkbox checked={staff} onChange={event => setStaff(event.target.checked)}>Só quem acessa o painel</Checkbox></div>
      <Loadable state={state}><Table rowKey="uid" dataSource={rows} scroll={{ x: 760 }} pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: 'Nenhum usuário encontrado.' }} columns={[
        { title: 'Usuário', render: (_, user) => <><strong>{user.name}</strong><br /><small>{user.email}</small></> },
        { title: 'Perfil', render: (_, user) => <><Tag color={roles[user.role]?.[1]}>{roles[user.role]?.[0] || user.role}</Tag>{user.owner && <Tag>Proprietário</Tag>}{user.role === 'employee' && <small>{user.permissions.length} permissões</small>}</> },
        { title: 'Último acesso', render: (_, user) => when(user.lastSignIn) || '—' },
        { title: '', align: 'right', render: (_, user) => user.owner || user.uid === boot.uid ? <small className="muted">{user.owner ? 'Acesso fixo' : 'Sua conta'}</small> : <Button onClick={() => setEditing({ ...user, permissions: [...user.permissions] })}>Gerenciar acesso</Button> },
      ]} /></Loadable>
    </Panel>
    <Drawer open={!!editing} onClose={() => setEditing(null)} size={440} title="Gerenciar acesso" extra={<Button type="primary" loading={busy === 'save'} onClick={() => run('save', save)}>Salvar acesso</Button>}>{editing && <div className="stack">
      <p><strong>{editing.name}</strong><br />{editing.email}</p>
      <Radio.Group vertical aria-label="Perfil" value={editing.role} onChange={event => setEditing({ ...editing, role: event.target.value })} options={[{ value: 'user', label: 'Usuário: não entra no painel' }, { value: 'employee', label: 'Funcionário: só o que você marcar abaixo' }, { value: 'administrator', label: 'Administrador: acesso completo' }]} />
      {editing.role === 'administrator' && <Alert type="warning" showIcon title="Administradores podem excluir produtos e mudar o acesso de outras pessoas." />}
      {editing.role === 'employee' && permissions.map(([title, items]) => <fieldset key={title}><legend>{title}</legend>{Object.entries(items).map(([permission, label]) => <Checkbox key={permission} checked={editing.permissions.includes(permission)} onChange={event => toggle(permission, event.target.checked)}>{label}</Checkbox>)}</fieldset>)}
    </div>}</Drawer>
  </>;
}
