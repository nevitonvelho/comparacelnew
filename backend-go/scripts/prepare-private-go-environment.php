<?php
// Prepare new private files only. Never edits the running Laravel/Next config.
declare(strict_types=1);
$directory = $argv[1] ?? '';
if (!preg_match('~^/var/tmp/comparacel-go-preparation\.[A-Za-z0-9]+$~D', $directory) || !is_dir($directory) || is_link($directory)) {
    throw new RuntimeException('Private preparation directory required.');
}
umask(0077);
$apiRoot = '/var/www/comparacel-api/current';
$frontPath = '/var/www/comparacel-frontend/shared/production.env';
require $apiRoot.'/vendor/autoload.php';
$api = Dotenv\Dotenv::createArrayBacked($apiRoot, '.env')->safeLoad();
$front = Dotenv\Dotenv::createArrayBacked(dirname($frontPath), basename($frontPath))->safeLoad();
$runningEnvironment = static function (string $unit): array {
    $pid = trim((string) shell_exec('systemctl show '.escapeshellarg($unit).' --property=MainPID --value'));
    if (!ctype_digit($pid) || (int) $pid < 2) throw new RuntimeException('Existing application process is unavailable.');
    $raw = file_get_contents('/proc/'.$pid.'/environ');
    if ($raw === false) throw new RuntimeException('Existing application environment is unavailable.');
    $values = [];
    foreach (explode("\0", $raw) as $entry) {
        if (!str_contains($entry, '=')) continue;
        [$name, $data] = explode('=', $entry, 2);
        $values[$name] = $data;
    }
    return $values;
};
$nodeRunning = $runningEnvironment('comparacel-admin-integrations.service');
$frontRunning = $runningEnvironment('comparacel-frontend.service');
foreach (array_keys($front) as $name) if (array_key_exists($name, $nodeRunning)) $front[$name] = $nodeRunning[$name];
foreach (['LARAVEL_API_TOKEN', 'ADMIN_CACHE_TOKEN', 'LARAVEL_SESSION_COOKIE'] as $name) {
    if (($front[$name] ?? '') !== ($frontRunning[$name] ?? '')) throw new RuntimeException('Running application settings do not match: '.$name);
}
$cachePath = $apiRoot.'/bootstrap/cache/config.php';
$config = is_file($cachePath) ? require $cachePath : [];
$value = static function (string $path, mixed $fallback = null) use ($config): mixed {
    $current = $config;
    foreach (explode('.', $path) as $part) {
        if (!is_array($current) || !array_key_exists($part, $current)) return $fallback;
        $current = $current[$part];
    }
    return $current;
};
$boolean = static fn (mixed $v): bool => $v === true || $v === 'true' || $v === '1' || $v === 1;
$origin = static function (string $url): string {
    $parts = parse_url($url);
    if (!$parts || ($parts['scheme'] ?? '') !== 'https' || empty($parts['host']) || isset($parts['user'])) {
        throw new RuntimeException('Expected HTTPS public origin.');
    }
    return 'https://'.$parts['host'].(isset($parts['port']) ? ':'.$parts['port'] : '');
};
$token = (string) $value('services.frontend.token', $api['LARAVEL_API_TOKEN'] ?? '');
$serviceToken = (string) $value('admin.service_token', $api['ADMIN_SERVICE_TOKEN'] ?? '');
if (strlen($token) < 32 || !hash_equals($token, $front['LARAVEL_API_TOKEN'] ?? '') || strlen($serviceToken) < 40 || !hash_equals($serviceToken, $front['ADMIN_SERVICE_TOKEN'] ?? '')) {
    throw new RuntimeException('Existing internal service tokens do not match.');
}
$key = (string) $value('app.key', $api['APP_KEY'] ?? '');
$keyBytes = str_starts_with($key, 'base64:') ? base64_decode(substr($key, 7), true) : $key;
if (!is_string($keyBytes) || strlen($keyBytes) !== 32) throw new RuntimeException('Existing session key unavailable.');
$cookie = (string) $value('session.cookie', $api['SESSION_COOKIE'] ?? '');
if ($value('session.serialization', 'json') !== 'json') throw new RuntimeException('Session serialization needs separate migration.');
if ($cookie === '' || $cookie !== ($front['LARAVEL_SESSION_COOKIE'] ?? 'comparacel_backend_session')) throw new RuntimeException('Existing cookie names do not match.');
$cacheToken = $front['ADMIN_CACHE_TOKEN'] ?? '';
if (strlen($cacheToken) < 40) throw new RuntimeException('Existing cache token unavailable.');
$password = bin2hex(random_bytes(24));
$previous = $value('app.previous_keys', array_filter(explode(',', $api['APP_PREVIOUS_KEYS'] ?? '')));
$emails = $value('admin.emails', array_filter(array_map('trim', explode(',', $api['ADMIN_EMAILS'] ?? $front['ADMIN_EMAILS'] ?? ''))));
$go = [
    'DATABASE_URL' => 'postgres://comparacel:'.$password.'@postgres:5432/comparacel_go_candidate_test?sslmode=disable',
    'REDIS_URL' => 'redis://redis:6379/0', 'FRONTEND_SERVICE_TOKEN' => $token,
    'LARAVEL_APP_KEY' => $key, 'LARAVEL_PREVIOUS_KEYS' => implode(',', $previous),
    'SESSION_COOKIE' => $cookie, 'SESSION_DOMAIN' => (string) $value('session.domain', $api['SESSION_DOMAIN'] ?? ''),
    'SESSION_SECURE_COOKIE' => $boolean($value('session.secure', $api['SESSION_SECURE_COOKIE'] ?? 'true')) ? 'true' : 'false',
    'SESSION_ENCRYPT' => $boolean($value('session.encrypt', $api['SESSION_ENCRYPT'] ?? 'false')) ? 'true' : 'false',
    'SESSION_LIFETIME' => (string) $value('session.lifetime', $api['SESSION_LIFETIME'] ?? '120'),
    'GOOGLE_CLIENT_ID' => (string) $value('services.google.client_id', $api['GOOGLE_LOGIN_CLIENT_ID'] ?? ''),
    'GOOGLE_CLIENT_SECRET' => (string) $value('services.google.client_secret', $api['GOOGLE_LOGIN_CLIENT_SECRET'] ?? ''),
    'GOOGLE_REDIRECT_URI' => (string) $value('services.google.redirect', $api['GOOGLE_LOGIN_REDIRECT_URI'] ?? ''),
    'PUBLIC_ORIGIN' => $origin((string) $value('app.url', $api['APP_URL'] ?? 'https://api.comparacel.com.br')),
    'FRONTEND_ORIGIN' => $origin((string) $value('admin.frontend_url', $api['ADMIN_FRONTEND_URL'] ?? 'https://comparacel.com.br')),
    'ADMIN_MANAGEMENT_URL' => $origin((string) $value('admin.management_url', $api['ADMIN_MANAGEMENT_URL'] ?? 'https://gerencia.comparacel.com.br')),
    'ADMIN_SERVICE_TOKEN' => $serviceToken, 'ADMIN_EMAILS' => implode(',', $emails),
    'FIREBASE_PROJECT_ID' => $api['FIREBASE_PROJECT_ID'] ?? $front['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] ?? 'comparacel',
    'CACHE_INVALIDATION_URL' => $front['ADMIN_CACHE_URL'] ?? 'https://comparacel.com.br/api/internal/catalog-cache',
    'CACHE_INVALIDATION_TOKEN' => $cacheToken, 'WRITES_ENABLED' => 'false',
    'PG_MAX_CONNECTIONS' => '4', 'GOMAXPROCS' => '2', 'GOMEMLIMIT' => '256MiB',
    'TRUSTED_PROXIES' => '127.0.0.1', 'OPENSEARCH_ENABLED' => 'false',
];
$searchEnabled = $boolean($value('catalog_matching.opensearch.enabled', $api['OPENSEARCH_ENABLED'] ?? 'false'));
$nodeSearchEnabled = ($front['OPENSEARCH_ENABLED'] ?? '') === 'true';
foreach (['OPENSEARCH_INDEX' => 'index', 'OPENSEARCH_USERNAME' => 'username', 'OPENSEARCH_PASSWORD' => 'password'] as $name => $field) {
    $go[$name] = (string) $value('catalog_matching.opensearch.'.$field, $api[$name] ?? '');
}
$searchUrl = parse_url((string) $value('catalog_matching.opensearch.url', $api['OPENSEARCH_URL'] ?? 'http://127.0.0.1:9200'));
$nodeSearchUrl = parse_url($front['OPENSEARCH_URL'] ?? '');
$localSearchHosts = ['127.0.0.1', 'localhost', 'opensearch', 'comparacel-opensearch-opensearch-1'];
if ($searchEnabled && (($searchUrl['scheme'] ?? '') !== 'http' || ($searchUrl['port'] ?? 9200) !== 9200 || !in_array($searchUrl['host'] ?? '', $localSearchHosts, true))) {
    throw new RuntimeException('Search transport needs separate review.');
}
if ($nodeSearchEnabled && (($nodeSearchUrl['scheme'] ?? '') !== 'http' || ($nodeSearchUrl['port'] ?? 9200) !== 9200 || !in_array($nodeSearchUrl['host'] ?? '', $localSearchHosts, true))) {
    throw new RuntimeException('Search transport needs separate review.');
}
$go['OPENSEARCH_ENABLED'] = $searchEnabled ? 'true' : 'false';
$go['OPENSEARCH_URL'] = 'http://127.0.0.1:9200';
foreach (['CATALOG_MATCH_SAFE_SCORE' => 'safe_score', 'CATALOG_MATCH_REVIEW_SCORE' => 'review_score',
    'CATALOG_MATCH_MINIMUM_MARGIN' => 'minimum_margin', 'CATALOG_MATCH_CANDIDATE_LIMIT' => 'candidate_limit',
    'CATALOG_MATCH_OFFER_TITLE_THRESHOLD' => 'offer_title_threshold', 'CATALOG_MATCH_VISUAL_THRESHOLD' => 'visual_threshold'] as $name => $field) {
    $setting = $value('catalog_matching.'.$field, $api[$name] ?? null);
    if ($setting !== null) $go[$name] = (string) $setting;
}
foreach (['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'ADMIN_EMAILS'] as $required) {
    if ($go[$required] === '') throw new RuntimeException('Required configuration unavailable: '.$required);
}
$node = $front;
unset($node['NODE_OPTIONS'], $node['HOSTNAME'], $node['PORT']);
$node['LARAVEL_BACKEND_URL'] = 'http://127.0.0.1:8080';
$node['LARAVEL_SESSION_COOKIE'] = $cookie;
$node['ADMIN_SERVICE_PORT'] = '3011';
$node['ADMIN_STATE_DIR'] = '/state';
$node['NODE_ENV'] = 'production';
$node['ADMIN_CACHE_URL'] = $go['CACHE_INVALIDATION_URL'];
$node['OPENSEARCH_ENABLED'] = $nodeSearchEnabled ? 'true' : 'false';
$node['OPENSEARCH_URL'] = 'http://127.0.0.1:9200';
$write = static function (string $path, array $values): array {
    if (file_exists($path)) throw new RuntimeException('Candidate file already exists; preserve it before retrying.');
    $contents = ''; $fingerprints = [];
    foreach ($values as $name => $data) {
        $data = (string) $data;
        $encoded = json_encode(str_replace('$', '$$', $data), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $contents .= $name.'='.$encoded."\n";
        $fingerprints[$name] = hash('sha256', $data);
    }
    file_put_contents($path, $contents, LOCK_EX); chmod($path, 0600);
    return $fingerprints;
};
$hashes = ['api' => $write($directory.'/api.env', $go), 'integrations' => $write($directory.'/integrations.env', $node)];
$compose = ['GO_DATABASE_NAME' => 'comparacel_go_candidate_test', 'GO_DATABASE_PASSWORD' => $password,
    'GO_API_IMAGE' => 'comparacel-go-candidate:20261031', 'GO_INTEGRATIONS_IMAGE' => 'comparacel-admin-candidate:20261031',
    'GO_API_ENV' => $directory.'/api.env', 'GO_INTEGRATIONS_ENV' => $directory.'/integrations.env',
    'GO_MEDIA_DIR' => '/var/lib/comparacel-go/media-candidate', 'GO_SESSION_COOKIE' => $cookie,
    'GO_SEARCH_NETWORK' => 'comparacel-opensearch_default', 'GO_SEARCH_PROXY_SCRIPT' => $directory.'/search-loopback.py',
    'GO_WRITES_ENABLED' => 'false'];
$write($directory.'/release.env', $compose);
file_put_contents($directory.'/environment-fingerprints.json', json_encode($hashes, JSON_THROW_ON_ERROR));
chmod($directory.'/environment-fingerprints.json', 0600);
echo json_encode(['privateCandidateEnvironmentPrepared' => true, 'sourceSessionKeyPreserved' => true,
    'sourceServiceTokensPreserved' => true, 'sourceCookiePreserved' => true, 'providerEnvironmentPreserved' => true,
    'proxyTrustNeedsFinalNetworkAddresses' => true, 'sourceConfigurationModified' => false], JSON_THROW_ON_ERROR)."\n";
