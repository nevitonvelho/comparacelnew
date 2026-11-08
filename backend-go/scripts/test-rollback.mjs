import { mkdtemp, cp, mkdir, symlink, writeFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

// Run from backend-go. Only the Docker contract MySQL in compose.contract.yaml
// and the explicit *_test PostgreSQL are accepted by the Go fixture.
const root = resolve('.');
const backend = resolve(process.argv.slice(2).find(arg => !arg.startsWith('--')) || '../../backcomparacel');
const temporary = await mkdtemp(join(tmpdir(), 'comparacel-go-reference-rollback-'));
const token = 'contract-fixture-token-with-at-least-32-bytes';
try {
  for (const name of ['bootstrap', 'config', 'routes']) {
    await cp(join(backend, name), join(temporary, name), { recursive: true, filter: path => !path.startsWith(join(backend, 'bootstrap/cache')) });
  }
  await cp(join(backend, 'composer.json'), join(temporary, 'composer.json'));
  await symlink(join(backend, 'vendor'), join(temporary, 'vendor'), 'dir');
  for (const name of ['bootstrap/cache', 'storage/framework/cache/data', 'storage/framework/sessions', 'storage/framework/views', 'storage/logs', 'storage/app/private']) {
    await mkdir(join(temporary, name), { recursive: true });
  }
  await writeFile(join(temporary, 'config/services.php'), `<?php return ['frontend'=>['token'=>'${token}']];\n`);
  await writeFile(join(temporary, 'config/filesystems.php'), `<?php return ['default'=>'local','disks'=>['local'=>['driver'=>'local','root'=>env('ROLLBACK_MEDIA_ROOT',storage_path('app/private')),'throw'=>true]]];\n`);
  const env = {
    ...process.env, APP_BASE_PATH: temporary, APP_ENV: 'testing', APP_DEBUG: 'false', APP_URL: 'https://api.comparacel.com.br',
    APP_KEY: 'base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', DB_CONNECTION: 'mysql', DB_HOST: '127.0.0.1', DB_PORT: '13306',
    DB_DATABASE: 'comparacel_local_test', DB_USERNAME: 'root', DB_PASSWORD: 'contract-fixture-only', DB_URL: '',
    CACHE_STORE: 'array', SESSION_DRIVER: 'database', LOG_CHANNEL: 'stderr',
    TEST_MYSQL_ADMIN_DSN: 'root:contract-fixture-only@tcp(127.0.0.1:13306)/comparacel_local_test?charset=utf8mb4',
    ROLLBACK_LARAVEL_REFERENCE_DIR: temporary, LARAVEL_REFERENCE_DIR: temporary,
    LARAVEL_FRONTEND_TOKEN: token, OPENSEARCH_ENABLED: 'false', OPENSEARCH_URL: '',
  };
  const targets = process.argv.includes('--all') ? ['./...'] : ['./internal/snapshot', '-run', 'TestMySQLCloneRollbackAfterGoWrites'];
  const result = spawnSync('go', ['test', '-race', '-tags=nomsgpack,integration', ...targets, '-count=1'], { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`rollback fixture failed (${result.status})`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
