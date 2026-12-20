import { Alert, Input, Skeleton } from 'antd';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';

/** Visual editor (Editor.js, served by the panel itself), loaded only where an article is edited. */
const scripts = ['editorjs', 'header', 'list', 'quote', 'table'];
let loading: Promise<void> | undefined;
const loadEditor = () => loading ??= (async () => {
  for (const name of scripts) await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `/painel/assets/blog-editor/${name}.js`; script.onload = () => resolve(); script.onerror = () => { script.remove(); reject(new Error(name)); };
    document.head.append(script);
  });
})().catch(error => { loading = undefined; throw error; });

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const plainText = (html: string) => { const template = document.createElement('template'); template.innerHTML = html; return template.content.textContent || ''; };
/** Plain version of the blocks, kept next to them for search, feeds and the AI. */
function blocksText(blocks: any[]): string {
  const list = (items: any[]): string[] => items.flatMap(item => [plainText(item.content), ...list(item.items || [])]);
  return blocks.flatMap(block => block.type === 'list' ? list(block.data.items) : block.type === 'table' ? (block.data.content || []).map((row: string[]) => row.map(plainText).join(' | ')) : [plainText(block.data.text || ''), ...(block.type === 'quote' && block.data.caption ? [plainText(block.data.caption)] : [])]).filter(Boolean).join('\n\n');
}
const i18n = { messages: {
  ui: { blockTunes: { toggler: { 'Click to tune': 'Opções do bloco', 'or drag to move': 'ou arraste para mover' } }, inlineToolbar: { converter: { 'Convert to': 'Converter em' } }, toolbar: { toolbox: { Add: 'Adicionar', Filter: 'Buscar' } } },
  toolNames: { Text: 'Texto', Heading: 'Título', List: 'Lista', Quote: 'Citação', Table: 'Tabela', Bold: 'Negrito', Italic: 'Itálico', Link: 'Link' },
  blockTunes: { delete: { Delete: 'Excluir', 'Click to delete': 'Clique para excluir' }, moveUp: { 'Move up': 'Mover para cima' }, moveDown: { 'Move down': 'Mover para baixo' } },
  tools: { table: { 'With headings': 'Com cabeçalho', 'Without headings': 'Sem cabeçalho', Stretch: 'Largura total', Collapse: 'Largura normal', 'Add column to left': 'Coluna à esquerda', 'Add column to right': 'Coluna à direita', 'Delete column': 'Excluir coluna', 'Add row above': 'Linha acima', 'Add row below': 'Linha abaixo', 'Delete row': 'Excluir linha', Heading: 'Cabeçalho' }, list: { Unordered: 'Lista com marcadores', Ordered: 'Lista numerada', Checklist: 'Lista de verificação' }, link: { 'Add a link': 'Adicionar link' } },
} };

export type RichTextHandle = { read: () => Promise<{ text: string; blocks?: any[] }> };
/** Uncontrolled: `text` and `blocks` are the starting content; use `read` to get the current one. */
export function RichText({ ref, text, blocks, label, max, onEdit }: { ref?: Ref<RichTextHandle>; text: string; blocks?: any[]; label: string; max: number; onEdit?: () => void }) {
  const holder = useRef<HTMLDivElement>(null), editor = useRef<any>(null), edit = useRef(onEdit), ready = useRef<Promise<boolean>>(null), typed = useRef(text), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [fallback, setFallback] = useState(text);
  edit.current = onEdit;
  useEffect(() => {
    let disposed = false, instance: any;
    // Resolves to whether the visual editor opened.
    ready.current = loadEditor().then(async () => {
      if (disposed) return false;
      const tools = window as any;
      const data = blocks?.length ? blocks : text.split(/\n\s*\n/).filter(Boolean).map(part => ({ type: 'paragraph', data: { text: escape(part).replaceAll('\n', '<br>') } }));
      instance = new tools.EditorJS({ holder: holder.current, minHeight: 70, placeholder: 'Escreva aqui ou use + para adicionar um bloco…', data: { blocks: data }, inlineToolbar: ['bold', 'italic', 'link'], i18n, onChange: () => edit.current?.(),
        tools: { header: { class: tools.Header, config: { levels: [3, 4], defaultLevel: 3 } }, list: { class: tools.EditorjsList, inlineToolbar: true, config: { defaultStyle: 'unordered', maxLevel: 4 } }, quote: { class: tools.Quote, inlineToolbar: true, config: { quotePlaceholder: 'Citação', captionPlaceholder: 'Fonte da citação' } }, table: { class: tools.Table, inlineToolbar: true, config: { rows: 3, cols: 3, withHeadings: true, maxRows: 60, maxCols: 12 } } } });
      await instance.isReady;
      if (!disposed) { editor.current = instance; setState('ready'); }
      return true;
    }).catch(() => { if (!disposed) setState('failed'); return false; });
    return () => { disposed = true; editor.current = null; void Promise.resolve(instance?.isReady).then(() => instance?.destroy?.()).catch(() => {}); };
  }, []);
  useImperativeHandle(ref, () => ({ read: async () => {
    const result = !await ready.current ? { text: typed.current, ...(blocks?.length && typed.current === text ? { blocks } : {}) } : await editor.current.save().then((data: any) => ({ text: blocksText(data.blocks), blocks: data.blocks }));
    if (result.text.length > max) throw new Error(`“${label}” passa do limite de ${max.toLocaleString('pt-BR')} caracteres.`);
    return result;
  } }), [label, max]);
  return <div className="rich" role="group" aria-label={label}>
    {state === 'loading' && <Skeleton active title={false} paragraph={{ rows: 2 }} />}
    {state === 'failed' ? <><Alert type="warning" showIcon title="O editor visual não carregou. Edite o texto simples abaixo; os parágrafos são separados por uma linha em branco." /><Input.TextArea aria-label={label} autoSize={{ minRows: 4 }} value={fallback} onChange={event => { setFallback(event.target.value); typed.current = event.target.value; onEdit?.(); }} /></>
      : <div ref={holder} hidden={state !== 'ready'} />}
  </div>;
}
