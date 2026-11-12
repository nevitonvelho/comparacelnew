import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = ts.transpileModule(await readFile('lib/seo-report-store.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { saveSeoReport, readSeoReport } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

function database() {
  const docs = new Map(), commits = [];
  const ref = id => ({ id, get: async () => ({ exists: docs.has(id), data: () => docs.get(id) }) });
  return { docs, commits,
    collection: () => ({ doc: ref }),
    getAll: async (...refs) => Promise.all(refs.map(item => item.get())),
    batch() { const writes = []; return { set: (item, data) => writes.push(['set', item.id, data]), delete: item => writes.push(['delete', item.id]), commit: async () => { commits.push(writes); for (const [op, id, data] of writes) op === 'set' ? docs.set(id, structuredClone(data)) : docs.delete(id); } }; } };
}
const rows = count => Array.from({ length: count }, (_, index) => ({ keys: [`https://comparacel.com.br/produto/p${index}`], clicks: 0, impressions: index % 50, ctr: 0, position: 10 }));

test('a report larger than one document is split in parts and read back whole', async () => {
  const db = database();
  await saveSeoReport(db, { fetchedAt: 'a', rows: rows(6000), previousRows: rows(100) });
  assert.equal(db.commits.length, 1, 'one atomic commit');
  for (const data of db.docs.values()) assert(JSON.stringify(data).length < 1048576, 'every document under 1 MB');
  assert.equal(db.docs.get('latest').snapshot.parts, 3);
  assert.equal(db.docs.get('latest').snapshot.rows[0].impressions, 49, 'main document keeps the rows with most impressions');
  const report = await readSeoReport(db);
  assert.equal(report.rows.length, 6000); assert.equal(report.previousRows.length, 100);
});

test('a smaller report removes the parts of the previous one', async () => {
  const db = database();
  await saveSeoReport(db, { fetchedAt: 'a', rows: rows(6000), previousRows: [] });
  await saveSeoReport(db, { fetchedAt: 'b', rows: rows(10), previousRows: [] });
  assert(!db.docs.has('latest-part-1') && !db.docs.has('latest-part-2'));
  assert.equal((await readSeoReport(db)).rows.length, 10);
});

test('parts from another report are ignored and old single-document reports still read', async () => {
  const db = database();
  db.docs.set('latest', { snapshot: { fetchedAt: 'new', parts: 2, rows: [{ impressions: 1 }], previousRows: [] } });
  db.docs.set('latest-part-1', { fetchedAt: 'old', rows: [{ impressions: 9 }], previousRows: [] });
  assert.equal((await readSeoReport(db)).rows.length, 1);
  db.docs.set('latest', { snapshot: { fetchedAt: 'x', rows: [{ impressions: 1 }, { impressions: 2 }] } });
  assert.equal((await readSeoReport(db)).rows.length, 2);
});
