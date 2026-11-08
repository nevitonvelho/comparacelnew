<?php
// Only consistent, read-only SQL counts and structural metadata. No PII output.
declare(strict_types=1);
try {
    $root = '/var/www/comparacel-api/current';
    require $root.'/vendor/autoload.php';
    $env = Dotenv\Dotenv::createArrayBacked($root, '.env')->safeLoad();
    $file = $root.'/bootstrap/cache/config.php';
    $config = is_file($file) ? require $file : [];
    $db = $config['database']['connections']['mysql'] ?? [
        'host' => $env['DB_HOST'] ?? '127.0.0.1', 'port' => $env['DB_PORT'] ?? '3306',
        'database' => $env['DB_DATABASE'] ?? '', 'username' => $env['DB_USERNAME'] ?? '', 'password' => $env['DB_PASSWORD'] ?? '',
    ];
    if (!empty($db['url'])) throw new RuntimeException('Database URL requires explicit review.');
    $pdo = new PDO('mysql:host='.$db['host'].';port='.$db['port'].';dbname='.$db['database'].';charset=utf8mb4', $db['username'], $db['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 10]);
    $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    $pdo->exec('SET TRANSACTION READ ONLY');
    $pdo->beginTransaction();
    $counts = [];
    $exists = $pdo->prepare('SELECT count(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?');
    foreach (['firebase_documents', 'products', 'users', 'sessions', 'firebase_storage_objects', 'jobs', 'failed_jobs', 'job_batches'] as $table) {
        $exists->execute([$table]);
        $counts[$table] = (int) $exists->fetchColumn() === 1 ? (int) $pdo->query('SELECT count(*) FROM `'.$table.'`')->fetchColumn() : null;
    }
    $columns = $pdo->query('SHOW COLUMNS FROM users')->fetchAll(PDO::FETCH_COLUMN);
    $identity = [];
    foreach (['firebase_uid', 'google_subject'] as $column) {
        if (in_array($column, $columns, true)) $identity[$column] = (int) $pdo->query('SELECT count(*) FROM users WHERE `'.$column.'` IS NOT NULL AND `'.$column.'`<>\'\'')->fetchColumn();
    }
    $pdo->rollBack();
    echo json_encode(['capturedAt' => gmdate('c'), 'counts' => $counts, 'identityColumnsPopulated' => $identity,
        'sessionSerialization' => $config['session']['serialization'] ?? 'json',
        'mediaRoot' => realpath($config['filesystems']['disks']['local']['root'] ?? $root.'/storage/app/private'),
        'consistentReadOnlyTransaction' => true, 'productionModified' => false], JSON_THROW_ON_ERROR)."\n";
} catch (Throwable $error) {
    fwrite(STDERR, "Read-only runtime metadata audit failed; details redacted.\n");
    exit(1);
}
