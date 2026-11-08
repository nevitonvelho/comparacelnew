<?php

// Read-only verification against the dedicated restored staging clone.
use App\Http\Controllers\DataController;
use App\Support\DocumentStore;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

function ensure(bool $condition): void
{
    if (! $condition) {
        throw new RuntimeException('Staging return verification failed');
    }
}

function failed(Throwable $error): void
{
    fwrite(STDERR, 'Staging return failed; details redacted: '.$error::class.PHP_EOL);
    exit(1);
}
set_exception_handler('failed');
ensure(getenv('APP_ENV') === 'testing' && getenv('DB_HOST') === '127.0.0.1'
    && getenv('DB_DATABASE') === 'comparacel_return_test');
require '/var/www/api/vendor/autoload.php';
$app = require '/var/www/api/bootstrap/app.php';
$app->instance('request', Request::create('http://127.0.0.1/'));
$app->make(Kernel::class)->bootstrap();
set_exception_handler('failed');
ensure(app()->environment('testing')
    && config('database.connections.mysql.host') === '127.0.0.1'
    && config('database.connections.mysql.database') === 'comparacel_return_test');
DB::statement('START TRANSACTION READ ONLY');
$manifest = json_decode(file_get_contents('/return/manifest.json'), true, 512, JSON_THROW_ON_ERROR);
$counts = [];
foreach ($manifest['tables'] as $table) {
    $name = $table['name'];
    ensure(preg_match('/^[a-z][a-z0-9_]*$/D', $name) === 1);
    $counts[$name] = DB::table($name)->count();
    ensure($counts[$name] === $table['rows']);
}
$store = app(DocumentStore::class);
[$product, $deleted] = $store->documents(['products/staging-rollback-fixture', 'migrationRehearsal/deleted']);
ensure($product['data']->description === 'Created and updated only in the return clone'
    && $product['data']->integer === 9007199254740993 && $deleted['data'] === null);
$raw = DB::table('firebase_documents')->where('path_hash', hash('sha256', $product['path']))->first();
ensure($product['version'] === hash('sha256', $raw->payload));
ensure(DB::table('users')->where('firebase_uid', 'go-staging-rehearsal')->where('google_subject', 'go-staging-rehearsal')->exists());
$image = DB::table('firebase_storage_objects')->where('object_name', 'products/admin/staging-rollback-fixture.png')->first();
ensure($image !== null);
$response = app(DataController::class)->media($image->object_hash);
ensure(hash_file('sha256', $response->getFile()->getPathname()) === $image->sha256
    && $response->headers->get('Content-Type') === 'image/png'
    && str_contains($response->headers->get('Cache-Control'), 'immutable'));
DB::statement('ROLLBACK');
echo json_encode(['laravelReturnVerified' => true, 'tableCounts' => $counts,
    'syntheticCreateUpdateDelete' => true, 'documentVersionExact' => true,
    'syntheticIdentity' => true, 'syntheticMediaBytesMimeCache' => true], JSON_THROW_ON_ERROR).PHP_EOL;
