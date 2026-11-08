import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile, open } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { basename, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { products, settings } from './verify-staging.mjs';

const config = settings(), catalog = await products(config.snapshot);
const build = resolve(process.env.STAGING_FRONTEND_BUILD || '../.next/standalone');
const workspace = resolve(process.env.STAGING_FRONTEND_WORKSPACE || '');
assert.ok(process.env.STAGING_FRONTEND_WORKSPACE && process.env.STAGING_REPORT);
const preload = resolve('tests/fixtures/frontend-network.cjs');
const first = catalog.publicRows[0], second = catalog.publicRows.find(p => p.category === first.category && p.id !== first.id);
const paths = ['/', '/catalogo', '/celulares', `/produto/${encodeURIComponent(first.id)}`, '/sitemap.xml', '/busca', '/compare'];
if (second) paths.push(`/comparar/${[first.id, second.id].sort().join('-vs-')}`);
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
function semantic(response, html) {
  if (response.status >= 300 && response.status < 400) return { status: response.status, location: response.headers.get('location') };
  if (response.headers.get('content-type')?.includes('xml')) {
    const $ = load(html, { xmlMode: true });
    return { status: response.status, sitemapLocations: $('loc').map((_, el) => $(el).text()).get().sort() };
  }
  const $ = load(html);
  const jsonLd = $('script[type="application/ld+json"]').map((_, el) => JSON.stringify(canonical(JSON.parse($(el).text())))).get().sort();
  const metadata = $('meta[name],meta[property]').map((_, el) => [[$(el).attr('name') || $(el).attr('property'), $(el).attr('content')]]).get().sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  $('script,style,template').remove();
  return { status: response.status, title: $('title').text(), h1: $('h1').map((_, el) => $(el).text()).get(), canonical: $('link[rel=canonical]').attr('href'), metadata, jsonLd,
    visibleTextSHA256: createHash('sha256').update($('body').text().replace(/\s+/g, ' ').trim()).digest('hex') };
}
async function capture(backend, index, requested) {
  const directory = join(workspace, backend);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  assert.ok(!existsSync(join(directory, 'server.js')), 'new private frontend workspace required');
  await cp(build, directory, { recursive: true, filter: path => !basename(path).startsWith('.env') && !path.includes('/.next/cache/') });
  if (!existsSync(join(directory, '.next/static'))) await cp(resolve('../.next/static'), join(directory, '.next/static'), { recursive: true });
  const port = 29300 + index, origin = `http://127.0.0.1:${port}`;
  const log = await open(join(directory, 'server.log'), 'w', 0o600);
  const child = spawn(process.execPath, ['--max-old-space-size=384', '--require', preload, join(directory, 'server.js')], { cwd: directory,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', PORT: String(port), HOSTNAME: '127.0.0.1', LARAVEL_BACKEND_URL: config[backend], LARAVEL_API_TOKEN: config.token,
      ADMIN_CACHE_TOKEN: config.token, NEXT_PUBLIC_SITE_URL: 'https://comparacel.com.br', STAGING_NETWORK_REPORT: join(directory, 'network.json') },
    stdio: ['ignore', log.fd, log.fd] });
  const exit = once(child, 'exit');
  const output = {};
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) break;
      try { const r = await fetch(`${origin}/api/internal/catalog-cache`, { method: 'POST', headers: { Authorization: `Bearer ${config.token}` }, signal: AbortSignal.timeout(1500) }); if (r.status === 200) { ready = true; break; } } catch { /* await startup */ }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(ready, `${backend} frontend not ready; private log retained`);
    const queue = [...requested];
    for (let i = 0; i < queue.length; i++) {
      const path = queue[i];
      const started=performance.now();
      const response = await fetch(`${origin}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(600000) });
      const html = await response.text();
      const value = semantic(response, html);
      assert.ok([200, 307, 308].includes(response.status), `${backend} SSR status ${response.status}; private log retained`);
      output[path] = { semantic: value, cache: response.headers.get('x-nextjs-cache'), seconds:(performance.now()-started)/1000 };
      console.log(JSON.stringify({backend,route:i+1,status:response.status,seconds:output[path].seconds}));
      if (value.location) {
        const target = new URL(value.location, origin);
        assert.ok([new URL(origin).hostname, 'comparacel.com.br', 'www.comparacel.com.br'].includes(target.hostname), 'unexpected redirect origin');
        const localPath = target.pathname + target.search;
        if (!queue.includes(localPath)) queue.push(localPath);
        assert.ok(queue.length <= 30, 'unexpected redirect chain');
      }
      if (response.status === 200 && path.startsWith('/produto/')) {
        const cached = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(600000) });
        assert.deepEqual(semantic(cached, await cached.text()), value, 'cached product output changed');
        output[path].cachedHeader = cached.headers.get('x-nextjs-cache');
        output[path].repeatedProductEqual = true;
      }
    }
  } finally {
    child.kill('SIGTERM');
    const timeout = setTimeout(() => child.kill('SIGKILL'), 10000);
    await exit; clearTimeout(timeout); await log.close();
  }
  const network = JSON.parse(await readFile(join(directory, 'network.json'), 'utf8'));
  assert.ok(network.allowed > 0 && network.blocked === 0, 'frontend audit must use only the local backend');
  assert.ok(Object.values(output).some(row => row.repeatedProductEqual), 'canonical product HTML and repeat must be checked');
  return { output, network };
}
const a = await capture('laravel', 0, paths), b = await capture('go', 1, Object.keys(a.output));
const checks = [];
for (const path of Object.keys(a.output)) {
  try { assert.deepEqual(a.output[path].semantic, b.output[path].semantic); } catch {
    await writeFile(join(workspace, 'semantic-diff.json'), JSON.stringify({ path, laravel: a.output[path], go: b.output[path] }, null, 2), { mode: 0o600 });
    throw new Error('SSR/SEO contract mismatch; details retained privately');
  }
  assert.equal(a.output[path].repeatedProductEqual, b.output[path].repeatedProductEqual);
  checks.push({ path, status: a.output[path].semantic.status, equal: true, repeatedProductEqual:a.output[path].repeatedProductEqual, laravelSeconds:a.output[path].seconds,goSeconds:b.output[path].seconds, laravelCache: a.output[path].cache, goCache: b.output[path].cache, laravelCachedHeader: a.output[path].cachedHeader, goCachedHeader: b.output[path].cachedHeader });
}
const report = { snapshot: config.snapshotID, buildID: (await readFile(join(build, '.next/BUILD_ID'), 'utf8')).trim(), sameBuild: true, checks, network: { laravel: a.network, go: b.network } };
await writeFile(process.env.STAGING_REPORT, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
console.log(JSON.stringify({ sameBuild: true, routesChecked: checks.length, allSemanticsEqual: true }));
