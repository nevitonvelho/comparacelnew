import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const module = await import(url(compile(await readFile('frontend-astro/src/lib/cache-headers.ts', 'utf8'))));
const { pageCacheControl, SHARED_CACHE, NO_STORE } = module;

// previewMode() reads process.env on every call, so the variable has to stay set
// for the duration of the assertions, not only while the module is imported.
function withPreviewMode(value, body) {
  const previous = process.env.PREVIEW_MODE;
  if (value === undefined) delete process.env.PREVIEW_MODE; else process.env.PREVIEW_MODE = value;
  try { body(); } finally {
    if (previous === undefined) delete process.env.PREVIEW_MODE; else process.env.PREVIEW_MODE = previous;
  }
}

test('public views are shareable while personalised, error and preview responses are not', () => {
  withPreviewMode('false', () => {
    for (const view of ['home', 'catalog', 'product', 'comparison', 'brands', 'popular', 'community', 'blog', 'article', 'blog-about', 'stories', 'sobre', 'contato', 'politica-de-privacidade', 'politica-de-cookies', 'termos-de-uso', 'transparencia']) {
      assert.equal(pageCacheControl({ view }), SHARED_CACHE, view);
    }

    // Personalised and administrative views must never reach a shared cache, and an
    // unknown view stays uncacheable so a new private page is safe by default.
    for (const view of ['account', 'admin', 'error', 'mobile', undefined, '']) {
      assert.equal(pageCacheControl({ view }), NO_STORE, String(view));
    }

    // Failures must not be pinned: a 503 outage or a 404 would otherwise be served
    // from cache for a minute after the site recovered.
    assert.equal(pageCacheControl({ view: 'catalog', status: 503 }), NO_STORE);
    assert.equal(pageCacheControl({ view: 'product', status: 404 }), NO_STORE);
    assert.equal(pageCacheControl({ view: 'catalog', status: 200 }), SHARED_CACHE);

    // noindex marks a page as not for the public index; it also stays out of caches.
    assert.equal(pageCacheControl({ view: 'catalog', noindex: true }), NO_STORE);
  });

  assert.match(SHARED_CACHE, /^public,/);
  assert.match(SHARED_CACHE, /max-age=0/);
  assert.match(SHARED_CACHE, /s-maxage=60/);
  assert.match(SHARED_CACHE, /stale-while-revalidate=300/);
  assert.equal(NO_STORE, 'private, no-store');
});

test('preview builds never advertise a shareable cache', () => {
  // Unset counts as preview: production must opt out explicitly with 'false'.
  for (const mode of ['true', undefined]) {
    withPreviewMode(mode, () => {
      assert.equal(pageCacheControl({ view: 'catalog' }), NO_STORE, `PREVIEW_MODE=${mode}`);
      assert.equal(pageCacheControl({ view: 'home' }), NO_STORE, `PREVIEW_MODE=${mode}`);
    });
  }
});
