<?php

use App\Support\CatalogMatching\AwinIdentity;
use App\Support\CatalogMatching\ProductComparator;
use App\Support\CatalogMatching\ProductIdentity;
use App\Support\DocumentStore;
use Illuminate\Auth\SessionGuard;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Ramsey\Uuid\Uuid;

// Test-only reference process. No production environment or database is loaded.
$base = getenv('LARAVEL_REFERENCE_DIR');
if (! $base || ! str_starts_with(realpath($base), sys_get_temp_dir().'/comparacel-go-reference-')) {
    throw new RuntimeException('Isolated reference application required');
}
require $base.'/vendor/autoload.php';
$overlay = dirname(__DIR__, 2).'/deploy/laravel-admin/app/';
spl_autoload_register(function ($class) use ($overlay) {
    if (str_starts_with($class, 'App\\')) {
        $file = $overlay.str_replace('\\', '/', substr($class, 4)).'.php';
        if (is_file($file)) {
            require $file;
        }
    }
}, true, true);
$app = require $base.'/bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();
set_exception_handler(function (Throwable $error): void {
    fwrite(STDERR, 'Isolated reference failed: '.$error::class.' at '.basename($error->getFile()).':'.$error->getLine().PHP_EOL);
    exit(1);
});
$referenceDatabase = config('database.connections.mysql.database');
$rollbackClone = getenv('ROLLBACK_LARAVEL_REFERENCE_DIR') === $base && is_string($referenceDatabase)
    && preg_match('/^rollback_dst_[0-9]+_[0-9]+_test$/', $referenceDatabase) === 1;
if (($referenceDatabase !== 'comparacel_local_test' && ! $rollbackClone)
    || (string) config('database.connections.mysql.port') !== '13306'
    || config('database.connections.mysql.host') !== '127.0.0.1'
    || ! app()->environment('testing')) {
    throw new RuntimeException('Refusing non-isolated reference database');
}
Carbon::setTestNow('2026-10-30T12:34:56.123456Z');
$mode = $argv[1] ?? 'request';
if ($mode === 'seed') {
    DB::table('firebase_imports')->insert([
        'id' => '11111111-1111-1111-1111-111111111111', 'checksum' => str_repeat('a', 64),
        'source_project' => 'test', 'manifest' => '{}', 'created_at' => now(),
    ]);
    $users = [];
    for ($index = 1; $index <= 1002; $index++) {
        $users[] = ['id' => $index, 'name' => 'Usuário '.$index, 'email' => 'user'.$index.'@example.test',
            'email_verified_at' => $index === 3 ? null : now(), 'password' => null,
            'created_at' => now(), 'updated_at' => now(), 'firebase_uid' => 'uid-'.$index,
            'disabled' => $index === 2, 'photo_url' => $index === 1 ? 'https://example.test/avatar.png' : null,
            'firebase_claims' => $index === 1 ? '{"admin":true,"level":2}' : null,
            'google_subject' => $index === 1 ? 'google-subject-1' : null];
    }
    foreach (array_chunk($users, 300) as $batch) {
        DB::table('users')->insert($batch);
    }
    DB::table('firebase_accounts')->insert([
        'uid' => 'uid-3', 'payload' => '{"providerData":[{"providerId":"password"},{"providerId":"google.com"},{"providerId":"google.com"}]}',
        'import_id' => '11111111-1111-1111-1111-111111111111',
    ]);
    $fixtures = [];
    foreach (['valid' => 1, 'disabled' => 2, 'anonymous' => null] as $kind => $userId) {
        $sessionId = substr(hash('sha256', 'contract-session-'.$kind), 0, 40);
        $session = ['_token' => str_repeat('c', 40)];
        if ($userId !== null) {
            $session['login_web_'.sha1(SessionGuard::class)] = $userId;
        }
        $serializedSession = json_encode($session, JSON_THROW_ON_ERROR);
        if (config('session.encrypt')) {
            $serializedSession = app('encrypter')->encrypt($serializedSession);
        }
        DB::table('sessions')->insert(['id' => $sessionId, 'user_id' => $userId,
            'payload' => base64_encode($serializedSession), 'last_activity' => now()->timestamp]);
        $cookieName = config('session.cookie');
        $encrypted = app('encrypter')->encrypt(CookieValuePrefix::create($cookieName, app('encrypter')->getKey()).$sessionId, false);
        $fixtures[$kind] = $cookieName.'='.rawurlencode($encrypted);
    }
    file_put_contents($base.'/session-fixtures.json', json_encode($fixtures, JSON_THROW_ON_ERROR));
    $store = app(DocumentStore::class);
    $store->commit([
        ['path' => 'products/a', 'operation' => 'create', 'data' => [
            'name' => 'Celular Modelo A 128 GB Preto', 'categorySlug' => 'celulares', 'brandName' => 'Marca', 'isActive' => true,
            'bestPriceCents' => 123456, 'adminRevision' => 3, 'tags' => ['5G', 'NFC'], 'nullable' => null,
            'emptyObject' => (object) [], 'emptyArray' => [], 'large' => 9007199254740993,
            'offers' => [['id' => 'oferta-a', 'storeName' => 'Loja', 'priceCents' => 123456, 'url' => 'https://www.awin1.com/pclick.php?p=123&a=456&m=789', 'is_available' => true]],
            'specs' => [['keySlug' => 'armazenamento', 'name' => 'Armazenamento', 'value_text' => '128 GB']],
            'updatedAt' => ['__comparacel_timestamp' => '2026-10-30T12:34:56.123456Z'],
        ]],
        ['path' => 'products/b', 'operation' => 'create', 'data' => ['name' => 'Modelo B', 'categorySlug' => 'celulares', 'isActive' => false, 'bestPriceCents' => null, 'tags' => [], 'adminRevision' => 10,
            'offers' => [['storeName' => 'Amazon', 'external_id' => 'B0OTHER001', 'url' => 'https://amazon.com.br/dp/B0OTHER001']]]],
        ['path' => 'products/galaxy-s25', 'operation' => 'create', 'data' => [
            'name' => 'Celular Samsung Galaxy S25 128GB 8GB RAM Preto', 'brandName' => 'Samsung', 'categorySlug' => 'celulares',
            'isActive' => true, 'adminRevision' => 7,
            'specs' => [['name' => 'EAN', 'value' => '4006381333931'], ['name' => 'MPN', 'value' => 'SM-S931B']],
            'offers' => [['storeName' => 'Amazon', 'external_id' => 'B0LINK0001', 'url' => 'https://amazon.com.br/dp/B0LINK0001']],
        ]],
        ['path' => 'products/ação-😀', 'operation' => 'create', 'data' => ['name' => 'Ação 中文 😀', 'categorySlug' => 'notebooks', 'isActive' => true, 'adminRevision' => 2]],
        ['path' => 'brands/marca', 'operation' => 'create', 'data' => ['name' => 'Marca']],
        ['path' => 'categories/celulares', 'operation' => 'create', 'data' => ['name' => 'Celulares', 'slug' => 'celulares']],
        ['path' => 'stores/loja', 'operation' => 'create', 'data' => ['name' => 'Loja']],
        ['path' => 'users/uid/likedProducts/a', 'operation' => 'create', 'data' => ['productId' => 'a', 'createdAt' => ['__comparacel_timestamp' => '2026-10-30T12:34:56.123456Z']]],
        ['path' => 'seoPages/comparar-a-vs-b', 'operation' => 'create', 'data' => ['path' => '/comparar/a-vs-b', 'title' => 'Comparar A vs B', 'custom' => ['preserve' => true]]],
    ], []);
    echo json_encode(['seeded' => true]);
    exit;
}
$rawInput = stream_get_contents(STDIN);
$input = json_decode($rawInput, true, 512, JSON_THROW_ON_ERROR);
$requestPayload = json_decode($rawInput, false, 512, JSON_THROW_ON_ERROR)->payload ?? null;
if (isset($input['uuid'])) {
    $fixedUuid = Uuid::fromString($input['uuid']);
    Str::createUuidsUsing(static fn () => $fixedUuid);
}
if ($mode === 'identity') {
    $identity = new ProductIdentity;
    $comparison = new ProductComparator;
    $product = $input['product'];
    $capture = $input['capture'];
    $result = ['expected' => $identity->make($product), 'actual' => $identity->make($capture),
        'comparison' => $comparison->compare($identity->make($product), $identity->make($capture)),
        'offer' => $comparison->compareOffer($identity->make($product), $identity->make($capture)),
        'awin' => (new AwinIdentity($identity, $comparison))->compare($product, $capture)];
    echo json_encode($result, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
if ($mode === 'admin-dashboard') {
    echo json_encode(app(App\Support\Admin\CatalogRepository::class)->dashboard((bool) ($input['includeUsers'] ?? false)), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
$server = ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json', 'HTTP_HOST' => 'api.comparacel.com.br', 'HTTPS' => 'on'];
if (($input['authenticated'] ?? true) === true) {
    $server['HTTP_AUTHORIZATION'] = 'Bearer '.config('services.frontend.token');
}
$cookies = [];
foreach (explode(';', $input['cookie'] ?? '') as $part) {
    $pair = explode('=', trim($part), 2);
    if (count($pair) === 2) {
        $cookies[$pair[0]] = rawurldecode($pair[1]);
    }
}
foreach ($input['headers'] ?? [] as $name => $value) {
    $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
}
$request = Request::create($input['path'] ?? '/api/v1/internal/'.$input['action'], $input['method'] ?? 'POST', [], $cookies, [], $server, json_encode($requestPayload, JSON_THROW_ON_ERROR | JSON_PRESERVE_ZERO_FRACTION));
$response = $kernel->handle($request);
if ($mode === 'media') {
    $file = $response instanceof Symfony\Component\HttpFoundation\BinaryFileResponse ? $response->getFile()->getPathname() : null;
    echo json_encode(['status' => $response->getStatusCode(), 'contentType' => $response->headers->get('Content-Type'), 'cacheControl' => $response->headers->get('Cache-Control'), 'sha256' => $file ? hash_file('sha256', $file) : null], JSON_THROW_ON_ERROR);
    exit;
}
echo json_encode(['status' => $response->getStatusCode(), 'body' => json_decode($response->getContent(), false, 512, JSON_THROW_ON_ERROR)], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
