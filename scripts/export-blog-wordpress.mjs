// Turns the articles of the current blog into WordPress blocks. Reads "slug<TAB>json" lines, writes the file used by wordpress/importar.php.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url), ts = require('typescript');
const [input, output, covers] = process.argv.slice(2);
if (!covers) throw new Error('uso: export-blog-wordpress.mjs artigos.tsv artigos.json capas/');
// The articles keep the HTML the site already renders.
const compile = async (file, replace = code => code) => 'data:text/javascript;base64,' + Buffer.from(replace(ts.transpileModule(await readFile(root + file, 'utf8'), { compilerOptions: { module: 99, target: 9 } }).outputText)).toString('base64');
const admin = await compile('lib/admin-model.ts');
const model = await compile('lib/blog-model.ts', code => code.replace(/["']\.\/admin-model["']/, JSON.stringify(admin)));
const { renderBlogContent, renderBlogInline } = await import(await compile('lib/blog-render.ts', code => code.replace(/["']\.\/blog-model["']/, JSON.stringify(model)).replace(/["']cheerio["']/, JSON.stringify(import.meta.resolve('cheerio')))));

// Same rule as conciseTitle in lib/seo.ts: the titles Google already knows stay as they are.
function conciseTitle(value, limit = 47) {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const prefix = clean.slice(0, limit + 1), space = prefix.lastIndexOf(' ');
  return prefix.slice(0, space > limit / 2 ? space : limit).replace(/[,:;—–-]+$/, '').trim();
}
const attributes = value => Object.keys(value).length ? ' ' + JSON.stringify(value).replace(/--/g, '\\u002d\\u002d').replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026') : '';
const block = (name, html, value = {}) => `<!-- wp:${name}${attributes(value)} -->\n${html}\n<!-- /wp:${name} -->`;
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const heading = (html, level = 2, anchor = '') => block('heading', `<h${level} class="wp-block-heading"${anchor ? ` id="${anchor}"` : ''}>${html}</h${level}>`, level === 2 ? {} : { level });
const paragraphs = html => [...html.matchAll(/<p>(.*?)<\/p>/gs)].map(match => block('paragraph', match[0]));
function list(items, ordered) {
  const tag = ordered ? 'ol' : 'ul';
  return block('list', `<${tag} class="wp-block-list">${items.map(item => block('list-item', `<li>${renderBlogInline(item.content)}${item.items?.length ? list(item.items, ordered) : ''}</li>`)).join('\n\n')}</${tag}>`, ordered ? { ordered: true } : {});
}
function table({ content, withHeadings }) {
  const row = (cells, tag) => '<tr>' + cells.map(cell => `<${tag}>${renderBlogInline(cell)}</${tag}>`).join('') + '</tr>';
  const head = withHeadings ? `<thead>${row(content[0], 'th')}</thead>` : '', body = (withHeadings ? content.slice(1) : content).map(cells => row(cells, 'td')).join('');
  return block('table', `<figure class="wp-block-table"><table>${head}<tbody>${body}</tbody></table></figure>`, { hasFixedLayout: false });
}
function blocks(text, items) {
  if (!items?.length) return paragraphs(renderBlogContent(text || ''));
  return items.map(({ type, data }) => {
    if (type === 'paragraph') return block('paragraph', `<p>${renderBlogInline(data.text)}</p>`);
    if (type === 'header') return heading(renderBlogInline(data.text), data.level === 4 ? 4 : 3);
    if (type === 'quote') return block('quote', `<blockquote class="wp-block-quote">${block('paragraph', `<p>${renderBlogInline(data.text)}</p>`)}${data.caption ? `<cite>${renderBlogInline(data.caption)}</cite>` : ''}</blockquote>`);
    if (type === 'list') return list(data.items, data.style === 'ordered');
    if (type === 'table') return table(data);
    throw new Error('Bloco desconhecido: ' + type);
  });
}
const products = (ids, formato, nomes = {}) => `<!-- wp:comparacel/produtos${attributes({ ids, ...(Object.keys(nomes).length ? { nomes } : {}), ...(formato === 'cartao' ? {} : { formato }) })} /-->`;

const posts = (await readFile(input, 'utf8')).trim().split('\n').map(line => {
  const tab = line.indexOf('\t'), slug = line.slice(0, tab);
  // COPY escapes backslashes once.
  const post = JSON.parse(line.slice(tab + 1).replace(/\\\\/g, '\\'));
  const names = Object.fromEntries(post.sections.filter(section => section.productId).map(section => [section.productId, section.heading]));
  const content = [
    ...blocks(post.introduction, post.introductionBlocks),
    ...(post.productIds.length ? [heading('Produtos deste guia'), products(post.productIds, 'grade', names)] : []),
    ...(post.productIds.length > 1 ? [heading('Tabela comparativa', 2, 'comparativo'), products(post.productIds, 'tabela', names)] : []),
    ...post.sections.flatMap((section, index) => [heading(escape(section.heading), 2, `secao-${index + 1}`), ...(section.productId ? [products([section.productId], 'cartao')] : []), ...blocks(section.body, section.blocks)]),
    ...(post.sources?.length ? [heading('Fontes consultadas'), block('list', `<ul class="wp-block-list">${post.sources.map(source => block('list-item', `<li><a href="${escape(source.url).replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer">${escape(source.label)}</a></li>`)).join('\n\n')}</ul>`)] : []),
  ].join('\n\n');
  return { slug, title: post.title, seoTitle: `${conciseTitle(post.title)} | Blog ComparaCel`, description: post.description, category: post.category, author: post.author, authorBio: post.authorBio, status: post.status, reviewed: post.reviewed === true, publishAt: post.publishAt, updatedAt: post.updatedAt, cover: post.coverUrl, coverAlt: post.coverAlt || '', content };
});
// The media addresses have no extension: the type comes with the file. Covers already in the folder are kept.
await mkdir(covers, { recursive: true });
const saved = await readdir(covers), queue = posts.filter(post => post.cover);
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const post = queue.shift();
    const name = post.slug.slice(0, 80).replace(/-$/, '');
    const existing = saved.find(file => file.replace(/\.\w+$/, '') === name);
    if (existing) { post.cover = existing; continue; }
    const response = await fetch(post.cover, { signal: AbortSignal.timeout(120000) }), extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }[response.headers.get('content-type')?.split(';')[0]];
    if (!response.ok || !extension) throw new Error(`Capa de ${post.slug}: ${response.status} ${response.headers.get('content-type')}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    post.cover = `${name}.${extension}`;
    await writeFile(`${covers}/${post.cover}`, bytes);
  }
}));
await writeFile(output, JSON.stringify(posts));
console.log(`${posts.length} artigos: ${posts.filter(post => post.status !== 'draft' && Date.parse(post.publishAt) <= Date.now()).length} no ar, ${posts.filter(post => post.status !== 'draft' && Date.parse(post.publishAt) > Date.now()).length} agendados, ${posts.filter(post => post.status === 'draft').length} rascunhos`);
