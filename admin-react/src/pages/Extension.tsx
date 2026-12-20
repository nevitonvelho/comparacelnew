import { CopyOutlined, DownloadOutlined, KeyOutlined } from '@ant-design/icons';
import { Alert, Button, Input, Space, Steps } from 'antd';
import { useState } from 'react';
import { api, boot, copy, notify, useAction } from '../core';
import { PageHead, Panel } from '../ui';

export default function Extension() {
  const [key, setKey] = useState<{ key: string; expiresAt: string } | null>(null), [busy, run] = useAction();
  const revoke = async () => {
    if (!await notify.confirm({ title: 'Revogar a chave atual?', content: 'A extensão para de enviar dados até você gerar e colar uma chave nova.', ok: 'Revogar chave', danger: true })) return;
    await api('extension', 'DELETE', {}); setKey(null); notify.ok('Chave revogada.');
  };
  return <>
    <PageHead title="Extensão e automação" text="A extensão coleta produtos, atualiza preços, links de afiliado e fichas técnicas direto das lojas." />
    <Panel title="Instalar ou atualizar">
      <Steps orientation="vertical" items={[
        { status: 'process', title: 'Baixe o arquivo', content: <Button type="primary" icon={<DownloadOutlined />} href={`${boot.site}/extensions/comparacel-collector.zip`}>Baixar extensão atual</Button> },
        { status: 'process', title: 'Carregue no Chrome', content: <>Descompacte o arquivo, abra <code>chrome://extensions</code>, ative o modo do desenvolvedor e carregue a pasta.</> },
        { status: 'process', title: 'Conecte com uma chave', content: <>Gere a chave abaixo e cole na conexão da extensão.</> },
      ]} />
    </Panel>
    <Panel title="Chave de conexão" text="A chave vale por 30 dias. Gerar outra substitui a anterior. As permissões da sua conta são verificadas em cada importação.">
      <div className="actions">
        <Button icon={<KeyOutlined />} loading={busy === 'create'} onClick={() => run('create', async () => { setKey(await api('extension', 'POST', {})); notify.ok('Chave gerada. Cole na conexão da extensão.'); })}>Gerar chave de conexão</Button>
        <Button danger loading={busy === 'revoke'} onClick={() => run('revoke', revoke)}>Revogar chave</Button>
      </div>
      {key && <Alert className="status" type="success" title="Copie agora: a chave não aparece de novo" description={<><Space.Compact block><Input readOnly aria-label="Chave de conexão" value={key.key} autoComplete="off" /><Button icon={<CopyOutlined />} onClick={() => copy(key.key)}>Copiar chave</Button></Space.Compact><p>Válida até {new Date(key.expiresAt).toLocaleString('pt-BR')}</p></>} />}
    </Panel>
  </>;
}
