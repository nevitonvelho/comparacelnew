import assert from 'node:assert/strict';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

export function loopback(value) {
  const url = new URL(value);
  assert.ok(url.protocol === 'http:' && url.hostname === '127.0.0.1' && !url.username && !url.password && !url.search && !url.hash, 'explicit loopback staging URL required');
  return url.origin;
}
export function settings() {
  const snapshot = resolve(process.env.STAGING_SNAPSHOT_DIR || '');
  assert.ok(process.env.STAGING_SNAPSHOT_DIR && process.env.STAGING_TOKEN?.length >= 40, 'private snapshot and fixture token required');
  const raw = readFileSync(join(snapshot, 'manifest.json'));
  return { snapshot, manifest: JSON.parse(raw), snapshotID: createHash('sha256').update(raw).digest('hex'), token: process.env.STAGING_TOKEN,
    laravel: loopback(process.env.STAGING_LARAVEL_URL), go: loopback(process.env.STAGING_GO_URL) };
}
export async function products(snapshot) {
  const rows = [], publicRows = [];
  for await (const line of createInterface({ input: createReadStream(join(snapshot, 'products.ndjson')), crlfDelay: Infinity })) {
    const row = JSON.parse(line), decode = key => row.cells[key] === null ? null : Buffer.from(row.cells[key], 'base64').toString('utf8');
    const id = decode('firebase_id');
    rows.push(id);
    const data = JSON.parse(decode('data'));
    if (decode('is_active') === '1' && !data.mergedInto && data.offers?.some(o => o.is_available === true && o.priceCents > 0)) publicRows.push({ id, slug: data.slug || id, category: data.categorySlug, brand: data.brandId });
  }
  assert.ok(rows.length && publicRows.length, 'populated snapshot required');
  return { rows, publicRows };
}
export async function request(base, token, action, payload) {
  const response = await fetch(`${base}/api/v1/internal/${action}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  if (response.status !== 200) throw new Error(`staging ${action} status ${response.status}; body redacted`);
  return response.json();
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const config = settings(), catalog = await products(config.snapshot);
  let checked = 0;
  for (let i = 0; i < catalog.rows.length; i += 200) {
    const payload = { paths: catalog.rows.slice(i, i + 200).map(id => `products/${id}`) };
    const a = await request(config.laravel, config.token, 'get', payload);
    const b = await request(config.go, config.token, 'get', payload);
    try { assert.deepEqual(a, b); } catch { throw new Error(`product contract mismatch at batch ${i / 200}; values redacted`); }
    checked += a.documents.length;
  }
  let queryChecks = 0;
  for (const payload of [
    { collection: 'products', limit: 50, order: [{ field: '__name__', direction: 'asc' }] },
    { collection: 'products', filters: [{ field: 'isActive', operator: '==', value: true }], limit: 50, order: [{ field: '__name__', direction: 'asc' }], fields: ['name', 'slug', 'categorySlug', 'offers'] },
    { collection: 'categories', order: [{ field: '__name__', direction: 'asc' }] },
    { collection: 'blogPosts', limit: 100 },
    { collection: 'webStories', limit: 100 },
  ]) {
    const a = await request(config.laravel, config.token, 'query', payload), b = await request(config.go, config.token, 'query', payload);
    try { assert.deepEqual(a, b); } catch { throw new Error(`query contract mismatch (${payload.collection}); values redacted`); }
    queryChecks++;
  }
  const a = await request(config.laravel, config.token, 'count', { collection: 'products' }), b = await request(config.go, config.token, 'count', { collection: 'products' });
  assert.deepEqual(a, b);
  const report = { snapshot: config.snapshotID, productsChecked: checked, queryChecks, count: a.count, allDataAndVersionsEqual: true };
  if (process.env.STAGING_REPORT) writeFileSync(process.env.STAGING_REPORT, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  console.log(JSON.stringify(report));
}
