<?php
// Offline Laravel decoder only: no application bootstrap, database or HTTP writes.
declare(strict_types=1);
set_exception_handler(static function (Throwable $error): void {
    fwrite(STDERR, "Offline snapshot reference failed; details redacted.\n");
    exit(1);
});
$snapshot = $argv[1] ?? '';
if (!preg_match('~^/var/lib/comparacel-go/rehearsal-[A-Za-z0-9-]+/snapshot$~D', $snapshot)) {
    throw new RuntimeException('Private rehearsal snapshot required.');
}
require '/var/www/comparacel-api/current/vendor/autoload.php';
$store = new App\Support\DocumentStore;
$wire = new ReflectionMethod($store, 'wire');
$collections = ['products', 'categories', 'brands', 'blogPosts', 'webStories', 'settings'];
$stream = fopen($snapshot.'/firebase_documents.ndjson', 'rb');
if ($stream === false) throw new RuntimeException('Snapshot unavailable.');
while (($line = fgets($stream)) !== false) {
    $row = json_decode($line, true, 512, JSON_THROW_ON_ERROR)['cells'];
    $path = base64_decode($row['document_path'], true);
    if ($path === false) throw new RuntimeException('Invalid snapshot path.');
    if (!in_array(explode('/', $path)[0], $collections, true)) continue;
    $payload = base64_decode($row['payload'], true);
    if ($payload === false) throw new RuntimeException('Invalid snapshot payload.');
    echo json_encode($wire->invoke($store, (object) ['document_path' => $path, 'payload' => $payload]), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)."\n";
}
if (!feof($stream)) throw new RuntimeException('Snapshot reference incomplete.');
fclose($stream);
