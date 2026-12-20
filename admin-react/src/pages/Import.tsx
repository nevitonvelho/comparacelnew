import { FileTextOutlined } from '@ant-design/icons';
import { Button, Checkbox, Input, Segmented, Select, Tag, Upload } from 'antd';
import { useRef, useState } from 'react';
import { api, failure, lines, native, notify, productUrl, refOptions, sleep, useGuard, useLoad, type Ref } from '../core';
import { A, Field, GoButton, PageHead, Panel, QueueProgress } from '../ui';

type Result = { line: string; ok: boolean; name: string; id?: string; notes: string[] };
export default function Import() {
  const categories = useLoad(async () => (await native('/referencias')).categories as Ref[]);
  const [source, setSource] = useState('amazon'), [category, setCategory] = useState<string>(), [text, setText] = useState(''), [images, setImages] = useState(true);
  const [results, setResults] = useState<Result[]>([]), [total, setTotal] = useState(0), [running, setRunning] = useState(false), [pausing, setPausing] = useState(false), paused = useRef(false);
  useGuard(running, 'A importação está em andamento e será interrompida.');
  const entries = [...new Set(lines(text).filter(line => !line.startsWith('#')))];
  const start = async () => {
    if (!category) return notify.error('Escolha a categoria dos produtos.');
    if (!entries.length) return notify.error('Cole ao menos um link.');
    if (text.length > 200000) return notify.error('A lista deve ter até 200 KB.');
    if (entries.length > 200) return notify.error('Use até 200 linhas por lote.');
    paused.current = false; setPausing(false); setRunning(true); setResults([]); setTotal(entries.length);
    try {
      for (let index = 0; index < entries.length && !paused.current; index++) {
        const line = entries[index];
        let row: Result;
        try { const result = await api('import', 'POST', { source, line, category, downloadImages: images }); row = { line, ok: true, name: result.product?.name || result.collected?.name || line, id: result.product?.id, notes: result.warnings || [] }; }
        catch (error) { row = { line, ok: false, name: line, notes: [(error as Error).message] }; }
        setResults(old => [...old, row]);
        if (index + 1 < entries.length && !paused.current) await sleep(4500);
      }
      notify.ok(paused.current ? 'Importação pausada.' : 'Lote concluído. Confira os resultados.');
    } finally { setRunning(false); }
  };
  const readFile = async (file: File) => { try { if (file.size > 200000) throw new Error('Use um arquivo de até 200 KB.'); setText(await file.text()); } catch (error) { failure(error); } };
  return <>
    <PageHead title="Importar produtos" text="Cole os links e o painel cria ou atualiza as fichas, um produto por vez."><GoButton href="/painel/extensao">Configurar extensão</GoButton></PageHead>
    <div className="split even">
      <Panel title="Links">
        <div className="stack">
          <div className="form-grid two">
            <Field label="Loja"><Segmented block disabled={running} value={source} onChange={setSource} options={[{ value: 'amazon', label: 'Amazon' }, { value: 'mercadolivre', label: 'Mercado Livre' }]} /></Field>
            <Field label="Categoria" required><Select showSearch={{ optionFilterProp: 'label' }} disabled={running} loading={categories.loading} placeholder="Escolha" value={category} onChange={setCategory} options={refOptions(categories.data)} /></Field>
          </div>
          <Field label="Links, um por linha" hint={source === 'mercadolivre' ? 'Use o link de afiliado e a URL do anúncio na mesma linha.' : 'Até 200 linhas. Linhas iniciadas por # são ignoradas.'}><Input.TextArea disabled={running} autoSize={{ minRows: 8, maxRows: 18 }} maxLength={200000} value={text} onChange={event => setText(event.target.value)} /></Field>
          <div className="actions between"><Upload accept=".txt,text/plain" showUploadList={false} disabled={running} beforeUpload={file => { void readFile(file); return false; }}><Button icon={<FileTextOutlined />}>Abrir arquivo .txt</Button></Upload><Checkbox disabled={running} checked={images} onChange={event => setImages(event.target.checked)}>Importar imagens</Checkbox></div>
          <div className="actions"><Button type="primary" loading={running} onClick={start}>{entries.length ? `Importar ${entries.length} ${entries.length === 1 ? 'link' : 'links'}` : 'Iniciar importação'}</Button><Button disabled={!running || pausing} onClick={() => { paused.current = true; setPausing(true); }}>Pausar após o produto atual</Button></div>
        </div>
      </Panel>
      <Panel title="Resultados">
        <QueueProgress done={results.length} total={total} running={running}>{results.length}/{total} · {results.filter(row => row.ok).length} importados · {results.filter(row => !row.ok).length} com falha </QueueProgress>
        {results.length ? <ol className="results">{results.map((row, index) => <li key={index}><Tag color={row.ok ? 'success' : 'error'}>{row.ok ? 'Importado' : 'Falhou'}</Tag>{row.id ? <A href={productUrl(row.id)}>{row.name}</A> : <span>{row.name}</span>}{row.notes.map(note => <small key={note}>{note}</small>)}</li>)}</ol> : !total && <p className="muted">Os produtos importados aparecem aqui, com link para revisar cada ficha.</p>}
      </Panel>
    </div>
  </>;
}
