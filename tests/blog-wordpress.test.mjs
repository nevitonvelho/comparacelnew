import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

test('articles become WordPress blocks with their text, products, anchors and schedule', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'blog-'));
  try {
    const post = { title: 'Qual a melhor TV de 55 polegadas para a sua sala em 2026', description: 'Resumo', category: 'Eletrônicos', author: 'Autor', authorBio: '', status: 'scheduled', reviewed: true, publishAt: '2999-01-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', coverUrl: '', coverAlt: '', introduction: '',
      introductionBlocks: [{ type: 'paragraph', data: { text: 'Texto com <b>negrito</b> e <a href="https://amzn.to/x">loja</a><script>alert(1)</script>' } }], productIds: ['tv-a', 'tv-b'], sources: [{ label: 'Fabricante & cia', url: 'https://example.test/a?b=1&c=2' }],
      sections: [{ heading: 'Tela de 55"', body: '', productId: 'tv-a', blocks: [{ type: 'list', data: { style: 'ordered', items: [{ content: 'um', items: [{ content: 'dentro', items: [] }] }] } }, { type: 'table', data: { withHeadings: true, content: [['A', 'B'], ['1', '2']] } }] }] };
    await writeFile(join(folder, 'posts.tsv'), 'melhor-tv\t' + JSON.stringify(post).replaceAll('\\', '\\\\') + '\n');
    const { stdout } = await promisify(execFile)(process.execPath, ['scripts/export-blog-wordpress.mjs', join(folder, 'posts.tsv'), join(folder, 'out.json'), join(folder, 'capas')]);
    assert.match(stdout, /1 artigos: 0 no ar, 1 agendados, 0 rascunhos/);
    const [article] = JSON.parse(await readFile(join(folder, 'out.json'), 'utf8'));
    assert.equal(article.slug, 'melhor-tv'); assert.equal(article.publishAt, post.publishAt);
    assert.equal(article.seoTitle, 'Qual a melhor TV de 55 polegadas para a sua | Blog ComparaCel');
    assert.match(article.content, /<p>Texto com <b>negrito<\/b> e <a href="https:\/\/amzn\.to\/x" rel="noopener noreferrer nofollow">loja<\/a>/);
    assert.doesNotMatch(article.content, /<script/);
    assert.match(article.content, /<h2 class="wp-block-heading" id="secao-1">Tela de 55"<\/h2>/);
    assert.match(article.content, /<!-- wp:comparacel\/produtos {"ids":\["tv-a","tv-b"\],"nomes":{"tv-a":"Tela de 55\\""},"formato":"tabela"} \/-->/);
    assert.match(article.content, /<!-- wp:list {"ordered":true} -->\n<ol class="wp-block-list"><!-- wp:list-item -->\n<li>um<!-- wp:list -->|<li>um<!-- wp:list {"ordered":true} -->/);
    assert.match(article.content, /<thead><tr><th>A<\/th><th>B<\/th><\/tr><\/thead><tbody><tr><td>1<\/td>/);
    assert.match(article.content, /href="https:\/\/example\.test\/a\?b=1&amp;c=2"[^>]*>Fabricante &amp; cia</);
    assert.equal((article.content.match(/<!-- wp:/g) ?? []).length - (article.content.match(/ \/-->/g) ?? []).length, (article.content.match(/<!-- \/wp:/g) ?? []).length);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
