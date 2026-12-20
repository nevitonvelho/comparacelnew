// Turns the rewritten guides into full posts: node content/blog-2026-12/build.mjs content/blog-2026-12/originais <output.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import electronics from './eletronicos.mjs';
import home from './casa.mjs';
export const bio = 'Responsável pelo ComparaCel, comparador de preços e fichas técnicas. Escreve os guias com base em fichas técnicas, informações dos fabricantes e preços registrados das lojas, sem testes práticos dos produtos.';
const plain = text => text.replace(/<[^>]+>/g, '');
const content = list => ({ body: list.map(plain).join('\n\n'), blocks: list.map(text => ({ type: 'paragraph', data: { text } })) });
const [, , originals, output] = process.argv;
const posts = [...electronics, ...home].sort((a, b) => a.file - b.file).map(item => {
  const old = JSON.parse(readFileSync(join(originals, `post${item.file}.json`), 'utf8')), intro = content(item.intro);
  return { slug: old.slug, status: old.status, reviewed: old.reviewed, publishAt: old.publishAt, revision: old.revision, author: old.author, authorBio: bio,
    title: item.title, description: item.description, category: item.category, introduction: intro.body, introductionBlocks: intro.blocks,
    coverUrl: item.cover ? null : old.coverUrl, coverAlt: item.coverAlt || old.coverAlt, coverProductId: item.cover || (item.products.includes(old.coverProductId) ? old.coverProductId : ''),
    productIds: item.products, sections: item.sections.map(s => ({ heading: s.h, ...content(s.p), ...(s.id ? { productId: s.id } : {}) })), sources: item.sources.map(([label, url]) => ({ label, url })) };
});
posts.forEach(post => { if (!post.coverUrl) post.coverUrl = 'https://api.comparacel.com.br/api/v1/media/6c28eb1646ba1cfb78f97854cddcef7d35acaf3a36d4030ac76483c8bd213cfd'; });
writeFileSync(output, JSON.stringify(posts, null, 1));
