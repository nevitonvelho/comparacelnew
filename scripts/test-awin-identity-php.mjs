import {mkdtemp, mkdir, cp, symlink, writeFile, rm} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';

// Reuse installed Laravel dependencies, with an isolated app and no .env copy.
// These tests mock the repository and never connect to the catalogue database.
const backend = resolve(process.argv[2] || '../backcomparacel');
const overlay = resolve('deploy/laravel-admin');
const temporary = await mkdtemp(join(tmpdir(), 'comparacel-awin-php-'));
const phpString = value => "'" + value.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'";
try {
 for (const name of ['bootstrap', 'config', 'routes']) await cp(join(backend, name), join(temporary, name), {
  recursive: true, filter: path => !path.startsWith(join(backend, 'bootstrap/cache')),
 });
 await cp(join(overlay, 'routes/api.php'), join(temporary, 'routes/api.php'));
 await cp(join(backend, 'composer.json'), join(temporary, 'composer.json'));
 for (const name of ['bootstrap/cache', 'storage/framework/cache/data', 'storage/framework/sessions', 'storage/framework/views', 'storage/logs']) {
  await mkdir(join(temporary, name), {recursive: true});
 }
 await symlink(join(backend, 'vendor'), join(temporary, 'vendor'), 'dir');
 const bootstrap = join(temporary, 'test-bootstrap.php');
 await writeFile(bootstrap, `<?php
require ${phpString(join(backend, 'vendor/autoload.php'))};
spl_autoload_register(function ($class) {
    if (str_starts_with($class, 'App\\\\')) {
        $file = ${phpString(join(overlay, 'app/'))}.str_replace('\\\\', '/', substr($class, 4)).'.php';
        if (is_file($file)) require $file;
    }
}, true, true);
`);
 const env = {...process.env, APP_BASE_PATH: temporary, APP_ENV: 'testing', CACHE_STORE: 'array', SESSION_DRIVER: 'array',
  LOG_CHANNEL: 'stderr', DB_CONNECTION: 'sqlite', DB_DATABASE: ':memory:', DB_URL: ''};
 for (const suite of ['tests/Unit', 'tests/Feature/AwinIdentityEndpointTest.php']) {
  const result = spawnSync('php', [join(backend, 'vendor/phpunit/phpunit/phpunit'), '--no-configuration', '--bootstrap', bootstrap,
   '--do-not-cache-result', join(overlay, suite)], {env, stdio: 'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) { process.exitCode = result.status || 1; break; }
 }
} finally {
 await rm(temporary, {recursive: true, force: true});
}
