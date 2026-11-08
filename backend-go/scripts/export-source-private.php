<?php
// Run only through SSH. Credentials remain in the source process environment;
// stdout is exclusively a snapshot ZIP. No database/service configuration is changed.
$root = '/var/www/comparacel-api/current';
$binary = $argv[1] ?? '';
if (!preg_match('~^/tmp/comparacel-go-staging-[a-zA-Z0-9-]+/snapshot$~', $binary) || !is_executable($binary)) {
    fwrite(STDERR, "Private export binary path required\n");
    exit(1);
}
require $root.'/vendor/autoload.php';
$app = require $root.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
try {
    $config = Illuminate\Support\Facades\DB::connection()->getConfig();
	if (($argv[2] ?? '') === 'media') {
		$metadata = dirname($binary).'/firebase_storage_objects.ndjson';
		$mediaRoot = Illuminate\Support\Facades\Storage::disk('local')->path('');
		$process = proc_open([$binary, '--mode=export-media-archive', '--media-metadata='.$metadata, '--media-root='.$mediaRoot], [0=>['pipe','r'],1=>STDOUT,2=>STDERR],$pipes,null,['PATH'=>'/usr/bin:/bin','GOMAXPROCS'=>'1','GOMEMLIMIT'=>'96MiB']);
		if (!is_resource($process)) { throw new RuntimeException('Could not start media export'); }
		fclose($pipes[0]);
		exit(proc_close($process));
	}
    $host = $config['host'] ?? '';
    if (!in_array($host, ['127.0.0.1', 'localhost'], true) || ($config['driver'] ?? '') !== 'mysql') {
        throw new RuntimeException('Source must be the local configured MySQL');
    }
    $network = !empty($config['unix_socket']) ? 'unix('.$config['unix_socket'].')' : 'tcp('.$host.':'.($config['port'] ?? 3306).')';
    $dsn = $config['username'].':'.$config['password'].'@'.$network.'/'.rawurlencode($config['database']).'?charset=utf8mb4&timeout=10s&readTimeout=30m';
    $env = ['PATH'=>'/usr/bin:/bin', 'MYSQL_SOURCE_DSN'=>$dsn, 'GOMAXPROCS'=>'1', 'GOMEMLIMIT'=>'96MiB', 'GOGC'=>'50'];
    $process = proc_open([$binary, '--mode=export-archive'], [0=>['pipe','r'], 1=>STDOUT, 2=>STDERR], $pipes, null, $env);
    if (!is_resource($process)) { throw new RuntimeException('Could not start export'); }
    fclose($pipes[0]);
    exit(proc_close($process));
} catch (Throwable $error) {
    fwrite(STDERR, "Read-only private source export failed; details redacted\n");
    exit(1);
}
