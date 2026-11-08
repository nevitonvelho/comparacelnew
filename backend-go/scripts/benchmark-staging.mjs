import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { availableParallelism, totalmem } from 'node:os';
import { settings, products } from './verify-staging.mjs';

const exec = promisify(execFile), config = settings(), catalog = await products(config.snapshot);
const duration = Number(process.env.LOAD_SECONDS || 8), rounds = Number(process.env.LOAD_ROUNDS || 3);
assert.ok(duration >= 2 && duration <= 120 && rounds >= 1 && rounds <= 5, 'bounded staging profile required');
const actions = [['get', { paths: [`products/${catalog.publicRows[0].id}`] }], ['query', { collection: 'products', limit: 50, order: [{ field: '__name__', direction: 'asc' }] }], ['count', { collection: 'products' }]];
const containers = ['comparacel-go-staging-php-1', 'comparacel-go-staging-go-1', 'comparacel-go-staging-mysql-1', 'comparacel-go-staging-postgres-1', 'comparacel-go-staging-nginx-1'];
function stats(values) {
  values.sort((a, b) => a - b);
  const p = fraction => values[Math.min(values.length - 1, Math.ceil(values.length * fraction) - 1)] ?? null;
  return { samples: values.length, p50: p(.5), p95: p(.95), p99: p(.99), max: values.at(-1) ?? null };
}
async function run(backend, vus, seconds, measured) {
  const base = config[backend], samples = Object.fromEntries(actions.map(([name]) => [name, []])), failures = {};
  const start = performance.now(), until = start + seconds * 1000;
  let resourceStop = false;
  const resources = [];
  const monitor = measured ? (async () => {
    while (!resourceStop) {
      const { stdout } = await exec('docker', ['stats', '--no-stream', '--format', '{{json .}}', ...containers], { timeout: 15000 });
      resources.push(...stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)));
      if (!resourceStop) await new Promise(resolve => setTimeout(resolve, 500));
    }
  })() : Promise.resolve();
  let finished;
  try {
    await Promise.all(Array.from({ length: vus }, async () => {
      while (performance.now() < until) {
        for (const [name, body] of actions) {
          const at = performance.now();
          try {
            const response = await fetch(`${base}/api/v1/internal/${name}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const raw = await response.text(), ms = performance.now() - at;
            const data = JSON.parse(raw);
            assert.equal(response.status, 200);
            if (name === 'count') assert.equal(data.count, catalog.rows.length);
            else { assert.ok(data.documents.length > 0); assert.ok(data.documents.every(d => d.data && /^[a-f0-9]{64}$/.test(d.version))); }
            samples[name].push(ms);
          } catch {
            failures[name] = (failures[name] || 0) + 1;
          }
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }));
    finished = performance.now();
  } finally {
    resourceStop = true;
    await monitor;
  }
  const elapsed = (finished - start) / 1000;
  const requests = Object.values(samples).reduce((sum, list) => sum + list.length, 0);
  return { backend, vus, seconds: elapsed, successfulRequests: requests, rps: requests / elapsed, failures, latencyMs: Object.fromEntries(Object.entries(samples).map(([name, values]) => [name, stats(values)])), resourceSamples: resources };
}

const results = [];
for (const vus of [1, 5, 10]) for (let round = 0; round < rounds; round++) {
  for (const backend of round % 2 ? ['go', 'laravel'] : ['laravel', 'go']) {
    await run(backend, vus, 2, false);
    const result = await run(backend, vus, duration, true);
    results.push({ round: round + 1, ...result });
    console.log(JSON.stringify({ backend, vus, round: round + 1, requests: result.successfulRequests, failures: result.failures, rps: result.rps }));
  }
}
const report = { snapshot: config.snapshotID, products: catalog.rows.length, profile: 'get+query50+count; 100ms cadence; warm cache; alternating order', sharedHost: true, logicalCPUs: availableParallelism(), hostMemoryBytes: totalmem(), apiCPUQuota: 2, apiMemoryMiB: 256, appDBConnections: 2, results };
assert.ok(process.env.STAGING_REPORT, 'explicit report destination required');
writeFileSync(process.env.STAGING_REPORT, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
assert.ok(results.every(result => Object.keys(result.failures).length === 0), 'benchmark had failures; inspect redacted report');
