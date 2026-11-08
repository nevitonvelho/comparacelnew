import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

// Run from backend-go. Only the Docker contract MySQL in compose.contract.yaml
// and the explicit *_test PostgreSQL are accepted by the Go fixture.
// The Laravel oracle this script used to build was removed with the overlay;
// the snapshot restore is now verified by the Go assertions alone.
const root = resolve('.');
const env = {
  ...process.env,
  TEST_MYSQL_ADMIN_DSN: 'root:contract-fixture-only@tcp(127.0.0.1:13306)/comparacel_local_test?charset=utf8mb4',
  OPENSEARCH_ENABLED: 'false', OPENSEARCH_URL: '',
};
const targets = process.argv.includes('--all') ? ['./...'] : ['./internal/snapshot', '-run', 'TestMySQLCloneRollbackAfterGoWrites'];
const result = spawnSync('go', ['test', '-race', '-tags=nomsgpack,integration', ...targets, '-count=1'], { cwd: root, env, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`rollback fixture failed (${result.status})`);
