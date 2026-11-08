import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const [phase, privateEnv, snapshot, report] = process.argv.slice(2);
const scripts = { parity: 'verify-staging.mjs', benchmark: 'benchmark-staging.mjs', frontend: 'verify-frontend-staging.mjs' };
assert.ok(scripts[phase] && privateEnv && snapshot && report, 'phase, private env, snapshot and report paths required');
assert.equal(statSync(privateEnv).mode & 0o077, 0, 'staging token file must be private');
const config = Object.fromEntries(readFileSync(privateEnv, 'utf8').split('\n').filter(Boolean).map(line => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)]; }));
const child = spawn(process.execPath, [join(import.meta.dirname, scripts[phase])], { cwd: resolve(import.meta.dirname, '..'), stdio: 'inherit', env: {
  ...process.env, STAGING_TOKEN: config.STAGING_SERVICE_TOKEN, STAGING_SNAPSHOT_DIR: resolve(snapshot), STAGING_REPORT: resolve(report),
  STAGING_GO_URL: 'http://127.0.0.1:28080', STAGING_LARAVEL_URL: 'http://127.0.0.1:28081',
  STAGING_FRONTEND_WORKSPACE: join(dirname(resolve(privateEnv)), `frontend-audit-${Date.now()}`),
} });
const [code] = await once(child, 'exit');
assert.equal(code, 0, `${phase} staging check failed; sensitive details remain private`);
