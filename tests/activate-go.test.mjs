import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const original = 'GO_API_IMAGE="api:old"\nGO_INTEGRATIONS_IMAGE="int:old"\nGO_WRITES_ENABLED="true"\n';

// Every external command is a stub: no Docker, network or server is involved.
// `broken` makes compose ("up") or the health probe ("health") fail for new images.
function run({ broken = '', freeKb = 9_000_000, api = 'api:new', integrations = 'int:new' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'activate-go-')), bin = join(dir, 'bin'), root = join(dir, 'root');
  mkdirSync(bin); mkdirSync(join(root, 'shared'), { recursive: true });
  const env = join(root, 'shared/release.env'), archive = join(dir, 'images.tar.zst'), log = join(dir, 'log');
  writeFileSync(env, original); writeFileSync(archive, 'x'); writeFileSync(log, '');
  const stub = (name, body) => writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  stub('zstd', 'echo data');
  stub('df', `printf 'Avail\\n${freeKb}\\n'`);
  stub('curl', `if [ "${broken}" = health ] && grep -q ':new' '${env}'; then exit 22; fi`);
  stub('docker', `echo "$*" >> '${log}'; case "$*" in load) cat >/dev/null;; *' up '*) if [ "${broken}" = up ] && grep -q ':new' '${env}'; then exit 1; fi;; esac`);
  const result = spawnSync('bash', [resolve('deploy/hetzner/activate-go.sh'), archive, 'tag1', api, integrations], { encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, COMPARACEL_GO_ROOT: root, COMPARACEL_RETRY_SECONDS: '0' } });
  const state = { ...result, env: readFileSync(env, 'utf8'), log: readFileSync(log, 'utf8'), backup: existsSync(`${env}.bak-tag1`), archive: existsSync(archive) };
  rmSync(dir, { recursive: true, force: true });
  return state;
}

test('activation switches only the requested images and keeps a backup', () => {
  const all = run();
  assert.equal(all.status, 0, all.stderr);
  assert.equal(all.env, original.replace('api:old', 'api:new').replace('int:old', 'int:new'));
  assert.ok(all.backup); assert.ok(!all.archive);
  const one = run({ api: '-' });
  assert.equal(one.status, 0, one.stderr);
  assert.equal(one.env, original.replace('int:old', 'int:new'));
});

test('a failed start or health check restores the previous images', () => {
  for (const broken of ['up', 'health']) {
    const failed = run({ broken });
    assert.equal(failed.status, 1, broken);
    assert.equal(failed.env, original, broken);
    assert.equal(failed.log.match(/ up /g).length, 2, broken);
    assert.match(failed.stderr, /Versão anterior restaurada e saudável/);
  }
});

test('low disk space stops before any change', () => {
  const low = run({ freeKb: 1000 });
  assert.equal(low.status, 1);
  assert.equal(low.env, original); assert.equal(low.log, ''); assert.ok(!low.backup);
});
