import assert from 'node:assert/strict';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const [privateEnv, candidatePath, mediaPath, report] = process.argv.slice(2);
assert.ok(privateEnv && candidatePath && mediaPath && report, 'private env, candidate, restored media and report required');
assert.equal(statSync(privateEnv).mode & 0o077, 0, 'private staging configuration required');
const config = Object.fromEntries(readFileSync(privateEnv, 'utf8').split('\n').filter(Boolean).map(line => {
  const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)];
}));
const sidecar = JSON.parse(readFileSync(join(candidatePath, 'rollback-export.json'), 'utf8'));
assert.equal(sidecar.pending_go_jobs, 0);
assert.equal(sidecar.queues_drained, true);
const args = ['run', '--rm', '--network', 'container:comparacel-go-staging-mysql-1', '--user', '1000:1000', '--read-only', '--cpus', '1', '--memory', '256m'];
for (const [key, value] of Object.entries({ APP_ENV:'testing', APP_DEBUG:'false', APP_KEY:'base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', DB_CONNECTION:'mysql', DB_HOST:'127.0.0.1', DB_PORT:'3306', DB_DATABASE:'comparacel_return_test', DB_USERNAME:'root', DB_PASSWORD:'staging-fixture-only', CACHE_STORE:'array', SESSION_DRIVER:'database', LOG_CHANNEL:'stderr', OPENSEARCH_ENABLED:'false' })) args.push('-e', `${key}=${value}`);
args.push('--tmpfs', '/tmp');
for (const path of ['bootstrap/cache', 'storage/framework', 'storage/logs']) args.push('--tmpfs', `/var/www/api/${path}:uid=1000,gid=1000,mode=0700`);
for (const [source, target] of [
  [join(config.STAGING_PRIVATE_DIR, 'api'), '/var/www/api'], [config.STAGING_VENDOR_DIR, '/var/www/api/vendor'],
  [mediaPath, '/var/www/api/storage/app/private'], [candidatePath, '/return'], [join(import.meta.dirname, 'verify-staging-return.php'), '/verify.php'],
]) args.push('--mount', `type=bind,src=${resolve(source)},dst=${target},readonly`);
args.push('--entrypoint', 'php', 'comparacel-go-staging-php:latest', '/verify.php');
const result = spawnSync('docker', args, { encoding:'utf8', maxBuffer:1024*1024 });
assert.equal(result.status, 0, 'Laravel return verification failed; inspect private staging');
const verified = JSON.parse(result.stdout);
assert.equal(verified.laravelReturnVerified, true);
const output = { baseline:sidecar.baseline, candidate:sidecar.candidate, restoredTables:Object.keys(verified.tableCounts).length, pendingGoJobs:0, productionRollbackCertified:false, ...verified };
writeFileSync(report, `${JSON.stringify(output, null, 2)}\n`, { mode:0o600 });
console.log(JSON.stringify({ restoredTables:output.restoredTables, laravelReturnVerified:true, productionRollbackCertified:false }));
