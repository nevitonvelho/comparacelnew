import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { brasiliaDate, cleanUrl, importArticle, markdownBlocks } from '../admin-react/src/blog-import.ts';
import { defaultBlogCover, withBlogCover } from '../lib/blog-covers.ts';

const example = JSON.parse(await readFile(new URL('../docs/blog-importacao-exemplo.json', import.meta.url), 'utf8'));
const context = (over = {}) => ({ slugs: ['ja-existe'], author: 'Pessoa Logada', authorBio: 'Bio da conta.', now: Date.parse('2026-12-20T12:00:00Z'), product: async slug => slug === 'geladeira-x' ? 'geladeira-x' : null, ...over });
const load = (change = {}, over) => importArticle(JSON.stringify({ ...example, ...change }), context(over));

test('the documented example fills every field, as an unreviewed draft', async () => {
  const { errors, article } = await load();
  assert.deepEqual(errors, []);
  assert.equal(article.post.status, 'draft'); assert.equal(article.post.reviewed, false);
  assert.equal(article.post.author, 'Pessoa Logada'); assert.equal(article.post.authorBio, 'Bio da conta.');
  assert.equal(article.brief.contentType, 'informational'); assert.equal(article.post.sections.length, 3);
  assert.deepEqual(article.post.sections[0].blocks.map(block => block.type), ['paragraph', 'list', 'header', 'list']);
  assert.equal(article.post.sections[1].blocks[0].type, 'table');
  assert.match(article.post.introductionBlocks[0].data.text, /<b>mesma língua<\/b>/);
  assert(!article.post.introduction.includes('**'));
});
test('problems are listed by field and nothing is returned to fill the editor', async () => {
  for (const [change, expected] of [
    [{ slug: 'ja-existe' }, /Slug repetido/], [{ slug: 'Com Espaço' }, /Slug: .* não é válido/], [{ titulo: ' ' }, /Título: campo obrigatório/], [{ descricao: '' }, /Descrição: campo obrigatório/],
    [{ introducao: '' }, /Introdução: campo obrigatório/], [{ categoria: '' }, /Categoria: campo obrigatório/], [{ secoes: [] }, /pelo menos uma seção/],
    [{ secoes: [{ titulo: '', conteudo: 'a' }] }, /Seção 1, título: campo obrigatório/], [{ secoes: [{ titulo: 'a', conteudo: 'b', produto_slug: 'nao-existe' }] }, /produto "nao-existe" não foi encontrado/],
    [{ tipo: 'noticia' }, /Tipo: "noticia"/], [{ situacao: 'publicado' }, /a importação não publica/], [{ situacao: 'agendado', data_publicacao: '' }, /informe quando/],
    [{ situacao: 'agendado', data_publicacao: '2026-01-01T08:00' }, /data futura/], [{ data_publicacao: '2027-02-30T08:00' }, /Data de publicação: use o formato/],
    [{ fontes: [{ nome: 'x', url: 'http://exemplo.com' }] }, /Fonte 1: use um endereço HTTPS/], [{ capa_url: 'https://exemplo.com/a.jpg', capa_alt: '' }, /Descrição da capa: campo obrigatório/],
    [{ titulo: 'a'.repeat(181) }, /181 caracteres; o limite é 180/], [{ titulo: 5 }, /Título: use um texto/],
  ]) { const result = await load(change); assert.equal(result.article, null, JSON.stringify(change)); assert(result.errors.some(text => expected.test(text)), `${expected} em ${result.errors}`); }
  assert.match((await importArticle('{ "titulo": ', context())).errors[0], /^JSON inválido/);
  assert.match((await importArticle('[]', context())).errors[0], /precisa ser um objeto/);
});
test('scheduling uses Brasília time and products accept a slug or a page address', async () => {
  const { article, errors } = await load({ situacao: 'agendado', data_publicacao: '2027-01-01T08:00', secoes: [{ titulo: 'A', conteudo: 'a', produto_slug: 'https://comparacel.com.br/produto/geladeira-x?a=1' }, { titulo: 'B', conteudo: 'b', produto_slug: 'geladeira-x' }] });
  assert.deepEqual(errors, []); assert.equal(article.post.status, 'scheduled'); assert.equal(article.post.publishAt, '2027-01-01T11:00:00.000Z'); assert.equal(article.post.reviewed, false);
  assert.deepEqual(article.post.productIds, ['geladeira-x']);
  assert.equal(brasiliaDate('2027-01-01T25:00'), null);
});
test('Markdown drops HTML, scripts and unsafe links, and reports it', () => {
  const notes = new Set(), html = JSON.stringify(markdownBlocks('Oi <b style="color:red">tu</b> [ruim](javascript:alert(1)) [http](http://a.com) ![x](https://a.com/x.png) a < b & c\n\n<script>alert(1)</script>\n\n<iframe src="https://a.com"></iframe>\n\n# Grande\n\n- [ ] item\n- **b**\n  1. dentro', notes));
  for (const part of ['<script', '<iframe', 'style=', 'javascript:', 'alert(1)<', '<img']) assert(!html.includes(part), part);
  assert(html.includes('a &lt; b &amp; c')); assert(html.includes('dentro')); assert(notes.size >= 4);
  assert.equal(cleanUrl('comparacel.com.br/blog/x'), 'https://comparacel.com.br/blog/x'); assert.equal(cleanUrl('/blog/x'), 'https://comparacel.com.br/blog/x');
  assert.equal(cleanUrl('https://a.com/p?utm_source=openai&id=2'), 'https://a.com/p?id=2'); assert.equal(cleanUrl('//a.com'), null);
});
test('each category has a default cover that exists', async () => {
  for (const [category, file] of [['Celulares', 'celular-e-carregador'], ['Casa e cozinha', 'casa-e-cozinha'], ['Eletrônicos e games', 'eletronicos-e-games'], ['Outra', 'geral'], ['', 'geral']]) {
    const cover = defaultBlogCover(category); assert.equal(cover.path, `/brand/capas/${file}.webp`); assert(cover.alt);
    assert((await readFile(new URL('../frontend-astro/public' + cover.path, import.meta.url))).length > 1000);
  }
});
test('the category cover only fills articles that have none', () => {
  const own = { category: 'Celulares', coverUrl: 'https://a.com/x.webp', coverAlt: 'x' };
  assert.equal(withBlogCover(own, 'https://comparacel.com.br'), own);
  assert.equal(withBlogCover({ ...own, coverUrl: '' }, 'https://comparacel.com.br').coverUrl, 'https://comparacel.com.br/brand/capas/celular-e-carregador.webp');
});
