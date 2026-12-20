import { Lexer, type Token, type Tokens } from 'marked';

/** Turns an article written elsewhere into the fields of the editor. Pure: never saves, publishes or marks as reviewed. */
export type Block = { type: 'paragraph' | 'header' | 'list' | 'quote' | 'table'; data: any };
export type Imported = {
  brief: { topic: string; contentType: string; keyword: string };
  post: {
    title: string; slug: string; description: string; category: string; author: string; authorBio: string;
    introduction: string; introductionBlocks: Block[]; sections: { heading: string; body: string; blocks: Block[]; productId: string }[];
    productIds: string[]; sources: { label: string; url: string }[]; coverUrl: string; coverAlt: string; coverProductId: string;
    status: 'draft' | 'scheduled'; reviewed: false; publishAt: string;
  };
};
export type ImportResult = { errors: string[]; warnings: string[]; article: Imported | null };

const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** `marked` keeps entities as typed; decoding first avoids showing "&amp;amp;". */
const decode = (value: string) => value.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[name]!);
const plainText = (html: string) => decode(html.replace(/<br>/g, '\n').replace(/<[^>]+>/g, ''));
const slugify = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** HTTPS address without tracking parameters, or null when it cannot be used as a link. */
export function cleanUrl(value: string): string | null {
  const raw = value.trim(), full = /^\/(?!\/)/.test(raw) ? `https://comparacel.com.br${raw}` : /^(www\.)?comparacel\.com\.br(\/|$)/i.test(raw) ? `https://${raw}` : raw;
  try {
    const url = new URL(full);
    if (url.protocol !== 'https:' || url.username || url.password || full.length > 2000) return null;
    if (![...url.searchParams.keys()].some(tracking)) return full;
    for (const name of [...url.searchParams.keys()]) if (tracking(name)) url.searchParams.delete(name);
    return url.href;
  } catch { return null; }
}
const tracking = (name: string) => /^(utm_\w+|gclid|fbclid|msclkid|msockid)$/i.test(name);

/** Markdown to the blocks of the visual editor. `notes` collects what had to be left out. */
export function markdownBlocks(markdown: string, notes: Set<string>): Block[] {
  const inline = (tokens: Token[] = []): string => tokens.map(raw => {
    const token = raw as any;
    switch (token.type) {
      case 'strong': return `<b>${inline(token.tokens)}</b>`;
      case 'em': return `<i>${inline(token.tokens)}</i>`;
      case 'del': return inline(token.tokens);
      case 'br': return '<br>';
      case 'codespan': return escapeHtml(decode(token.text));
      case 'link': {
        const href = cleanUrl(decode(token.href));
        if (!href) { notes.add(`Link sem endereço HTTPS virou texto: ${String(token.href).slice(0, 80)}`); return inline(token.tokens); }
        return `<a href="${escapeHtml(href)}">${inline(token.tokens)}</a>`;
      }
      case 'image': notes.add('Imagens no meio do texto não são aceitas e foram retiradas.'); return '';
      case 'html': if (/^<br\s*\/?>$/i.test(token.raw.trim())) return '<br>'; notes.add('Código HTML foi retirado do texto.'); return '';
      default: return token.tokens ? inline(token.tokens) : escapeHtml(decode(token.text ?? token.raw ?? '')).replaceAll('\n', ' ');
    }
  }).join('');
  const list = (token: Tokens.List): any[] => token.items.map(item => {
    const own: string[] = [], nested: any[] = [];
    for (const child of item.tokens as any[]) {
      if (child.type === 'list') nested.push(...list(child));
      else if (child.type !== 'space' && child.type !== 'checkbox') { const html = child.type === 'html' ? inline([child]) : child.tokens ? inline(child.tokens) : escapeHtml(decode(child.text || '')); if (html) own.push(html); }
    }
    return { content: own.join('<br>'), items: nested, ...(item.task ? { meta: { checked: !!item.checked } } : {}) };
  });
  return new Lexer({ gfm: true }).lex(markdown.trim()).flatMap((raw): Block[] => {
    const token = raw as any;
    switch (token.type) {
      case 'space': case 'hr': case 'def': return [];
      case 'heading':
        if (token.depth < 3) notes.add('Títulos # e ## dentro do texto viraram subtítulo (H3).');
        return [{ type: 'header', data: { text: inline(token.tokens), level: token.depth > 3 ? 4 : 3 } }];
      case 'list': return [{ type: 'list', data: { style: token.items.some((item: any) => item.task) ? 'checklist' : token.ordered ? 'ordered' : 'unordered', items: list(token) } }];
      case 'blockquote': return [{ type: 'quote', data: { text: token.tokens.filter((item: any) => item.type !== 'space').map((item: any) => item.type === 'list' ? list(item).map((entry: any) => entry.content).join('<br>') : inline(item.tokens)).join('<br>'), caption: '' } }];
      case 'table': return [{ type: 'table', data: { withHeadings: token.header.some((cell: any) => cell.text.trim()), content: [token.header, ...token.rows].map((row: any[]) => row.map(cell => inline(cell.tokens))).filter((row, index) => index || row.some(Boolean)) } }];
      case 'code': notes.add('Blocos de código viraram texto simples.'); return [{ type: 'paragraph', data: { text: escapeHtml(token.text).replaceAll('\n', '<br>') } }];
      case 'html': notes.add('Código HTML foi retirado do texto.'); return [];
      default: { const text = inline(token.tokens || [token]); return text.trim() ? [{ type: 'paragraph', data: { text } }] : []; }
    }
  });
}
/** Plain version stored next to the blocks; same rule as the visual editor. */
export function blocksText(blocks: Block[]): string {
  const items = (list: any[]): string[] => list.flatMap(item => [plainText(item.content), ...items(item.items)]);
  return blocks.flatMap(block => block.type === 'list' ? items(block.data.items) : block.type === 'table' ? block.data.content.map((row: string[]) => row.map(plainText).join(' | ')) : [plainText(block.data.text)]).filter(Boolean).join('\n\n');
}

/** Article dates without an offset are Brasília time. Null when the date does not exist. */
export function brasiliaDate(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.exec(value.trim());
  if (!match) return null;
  const day = new Date(`${match[1]}T00:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== match[1]) return null;
  const at = new Date(`${match[1]}T${match[2]}:00${match[3] || '-03:00'}`);
  return Number.isFinite(at.getTime()) ? at.toISOString() : null;
}

const types: Record<string, string> = { guia: 'product-guide', informativo: 'informational', seo: 'seo' };
const fields = ['assunto', 'tipo', 'palavra_chave', 'titulo', 'slug', 'descricao', 'introducao', 'secoes', 'fontes', 'capa_url', 'capa_alt', 'categoria', 'autor', 'sobre_autor', 'situacao', 'data_publicacao'];
export type ImportContext = {
  slugs: string[]; author: string; authorBio: string; now?: number;
  /** Catalog id of a product slug, or null when it has no active page. */
  product: (slug: string) => Promise<string | null>;
};
export async function importArticle(source: string, context: ImportContext): Promise<ImportResult> {
  const errors: string[] = [], warnings: string[] = [];
  const raw = source.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  if (!raw) return { errors: ['Cole o JSON do artigo.'], warnings, article: null };
  let input: Record<string, unknown>;
  try { input = JSON.parse(raw); } catch (error) { return { errors: [`JSON inválido: ${(error as Error).message}. Confira vírgulas, aspas e quebras de linha (use \\n dentro dos textos).`], warnings, article: null }; }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { errors: ['O JSON precisa ser um objeto com os campos do artigo.'], warnings, article: null };

  const unknown = Object.keys(input).filter(name => !fields.includes(name));
  if (unknown.length) warnings.push(`Campos desconhecidos ignorados: ${unknown.join(', ')}.`);
  const text = (holder: Record<string, unknown>, name: string, label: string, max: number, required = false) => {
    const value = holder[name];
    if (value != null && typeof value !== 'string') { errors.push(`${label}: use um texto.`); return ''; }
    const clean = (value || '').trim();
    if (required && !clean) errors.push(`${label}: campo obrigatório vazio.`);
    if (clean.length > max) errors.push(`${label}: ${clean.length} caracteres; o limite é ${max}.`);
    return clean;
  };
  const rich = (holder: Record<string, unknown>, name: string, label: string, max: number) => {
    const before = errors.length, markdown = text(holder, name, label, 60000, true);
    if (errors.length > before) return { body: '', blocks: [] as Block[] };
    const notes = new Set<string>(), blocks = markdownBlocks(markdown, notes), body = blocksText(blocks);
    if (!body.trim()) errors.push(`${label}: não sobrou texto depois de retirar o que não é aceito.`);
    if (body.length > max) errors.push(`${label}: ${body.length} caracteres; o limite é ${max}.`);
    if (blocks.length > 100 || JSON.stringify(blocks).length > 30000) errors.push(`${label}: texto com blocos demais. Divida em mais seções.`);
    if (blocks.some(block => block.type === 'table' && (block.data.content.length > 60 || block.data.content[0]?.length > 12))) errors.push(`${label}: a tabela passa de 60 linhas ou 12 colunas.`);
    warnings.push(...[...notes].map(note => `${label}: ${note}`));
    return { body, blocks };
  };

  const title = text(input, 'titulo', 'Título', 180, true);
  let slug = text(input, 'slug', 'Slug', 140);
  if (!slug && title) { slug = slugify(title).slice(0, 140).replace(/-$/, ''); warnings.push(`Slug vazio: criado a partir do título (${slug}).`); }
  if (slug && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || ['sobre', 'sitemap', 'robots', 'api'].includes(slug))) errors.push(`Slug: "${slug}" não é válido. Use só letras minúsculas sem acento, números e hífens.`);
  else if (context.slugs.includes(slug)) errors.push(`Slug repetido: já existe um artigo em /blog/${slug}.`);
  const description = text(input, 'descricao', 'Descrição', 320, true);
  if (description.length > 160 && description.length <= 320) warnings.push(`Descrição com ${description.length} caracteres: o Google costuma cortar depois de 160.`);
  const category = text(input, 'categoria', 'Categoria', 100, true);
  const intro = rich(input, 'introducao', 'Introdução', 6000);

  const productIds: string[] = [], sections: Imported['post']['sections'] = [];
  if (!Array.isArray(input.secoes) || !input.secoes.length) errors.push('Seções: inclua pelo menos uma seção.');
  else {
    if (input.secoes.length > 20) errors.push(`Seções: são ${input.secoes.length}; o limite é 20.`);
    if (input.secoes.length === 1) warnings.push('Só uma seção: para publicar ou agendar são necessárias pelo menos duas.');
    for (const [index, value] of input.secoes.slice(0, 20).entries()) {
      const label = `Seção ${index + 1}`;
      if (!value || typeof value !== 'object' || Array.isArray(value)) { errors.push(`${label}: use um objeto com titulo e conteudo.`); continue; }
      const heading = text(value, 'titulo', `${label}, título`, 180, true), content = rich(value, 'conteudo', `${label}, conteúdo`, 12000);
      const wanted = text(value, 'produto_slug', `${label}, produto_slug`, 600).replace(/[?#].*$/, '').replace(/\/$/, '').split('/').pop()!;
      let productId = '';
      if (wanted) {
        const found = /^[a-z0-9-]{1,400}$/.test(wanted) ? await context.product(wanted) : null;
        if (!found) errors.push(`${label}: o produto "${wanted}" não foi encontrado no catálogo.`);
        else { productId = found; if (!productIds.includes(found)) productIds.push(found); }
      }
      sections.push({ heading, body: content.body, blocks: content.blocks, productId });
    }
    if (productIds.length > 8) errors.push(`Produtos: são ${productIds.length}; o limite é 8 por artigo.`);
  }

  const sources: { label: string; url: string }[] = [];
  if (input.fontes != null && !Array.isArray(input.fontes)) errors.push('Fontes: use uma lista com nome e url.');
  else if (!(input.fontes as unknown[] | undefined)?.length) warnings.push('Nenhuma fonte informada.');
  else {
    const list = input.fontes as any[];
    if (list.length > 15) errors.push(`Fontes: são ${list.length}; o limite é 15.`);
    list.slice(0, 15).forEach((value, index) => {
      const label = `Fonte ${index + 1}`;
      if (!value || typeof value !== 'object') { errors.push(`${label}: use um objeto com nome e url.`); return; }
      const name = text(value, 'nome', `${label}, nome`, 180, true), address = text(value, 'url', `${label}, url`, 2000, true), url = address && cleanUrl(address);
      if (address && !url) errors.push(`${label}: use um endereço HTTPS completo.`);
      if (url && url !== address) warnings.push(`${label}: parâmetros de rastreamento retirados do link.`);
      sources.push({ label: name, url: url || '' });
    });
  }

  const coverAddress = text(input, 'capa_url', 'Capa', 2000), coverUrl = coverAddress && (cleanUrl(coverAddress) || '');
  if (coverAddress && !coverUrl) errors.push('Capa: use um endereço HTTPS completo em capa_url, ou null.');
  const coverAlt = text(input, 'capa_alt', 'Descrição da capa', 250, !!coverAddress);
  if (!coverAddress) warnings.push('Sem capa: o site mostra a imagem padrão da categoria até você escolher outra.');

  const type = text(input, 'tipo', 'Tipo', 40).toLowerCase();
  if (type && !types[type]) errors.push(`Tipo: "${type}" não existe. Use guia, informativo ou seo.`);
  const situation = text(input, 'situacao', 'Situação', 40).toLowerCase() || 'rascunho';
  if (situation.startsWith('publicad')) errors.push('Situação: a importação não publica. Use rascunho ou agendado e publique pelo painel.');
  else if (!['rascunho', 'agendado'].includes(situation)) errors.push(`Situação: "${situation}" não existe. Use rascunho ou agendado.`);
  const typed = text(input, 'data_publicacao', 'Data de publicação', 40), publishAt = typed ? brasiliaDate(typed) : '';
  if (publishAt === null) errors.push('Data de publicação: use o formato 2027-01-01T08:00 (horário de Brasília).');
  if (situation === 'agendado') {
    if (!typed) errors.push('Data de publicação: informe quando o artigo agendado deve sair.');
    else if (publishAt && Date.parse(publishAt) <= (context.now ?? Date.now())) errors.push('Data de publicação: escolha uma data futura para agendar.');
  }
  const topic = text(input, 'assunto', 'Assunto', 1000), keyword = text(input, 'palavra_chave', 'Palavra-chave', 120);
  const author = text(input, 'autor', 'Autor', 120) || context.author, bio = text(input, 'sobre_autor', 'Sobre o autor', 800);
  if (!author) warnings.push('Autor vazio: preencha na aba Publicação antes de publicar.');

  if (errors.length) return { errors, warnings, article: null };
  return { errors, warnings, article: {
    brief: { topic: topic || title, contentType: types[type] || 'product-guide', keyword },
    post: { title, slug, description, category, author, authorBio: bio || (author === context.author ? context.authorBio : ''), introduction: intro.body, introductionBlocks: intro.blocks, sections, productIds, sources, coverUrl, coverAlt, coverProductId: '', status: situation === 'agendado' ? 'scheduled' : 'draft', reviewed: false, publishAt: publishAt || '' },
  } };
}
