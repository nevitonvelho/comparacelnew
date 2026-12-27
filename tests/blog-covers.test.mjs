import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { defaultBlogCover, withBlogCover } from '../lib/blog-covers.ts';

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
