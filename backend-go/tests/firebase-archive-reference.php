<?php

use App\Support\FirebaseMigration\FirebaseArchive;
use App\Support\FirebaseMigration\FirebaseImporter;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Support\Carbon;

$base = getenv('ROLLBACK_LARAVEL_REFERENCE_DIR');
if (! $base || $base !== getenv('LARAVEL_REFERENCE_DIR')
    || ! str_starts_with(realpath($base), sys_get_temp_dir().'/comparacel-go-reference-')) {
    throw new RuntimeException('Isolated archive reference required');
}
require $base.'/vendor/autoload.php';
$app = require $base.'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
set_exception_handler(function (Throwable $error): void {
    fwrite(STDERR, 'Archive reference failed; details redacted: '.$error::class.PHP_EOL);
    exit(1);
});
if (! app()->environment('testing')
    || config('database.connections.mysql.host') !== '127.0.0.1'
    || (string) config('database.connections.mysql.port') !== '13306'
    || (config('database.connections.mysql.database') !== 'comparacel_local_test'
        && ! preg_match('/^rollback_dst_[0-9]+_[0-9]+_test$/', config('database.connections.mysql.database')))) {
    throw new RuntimeException('Refusing non-isolated archive reference database');
}
$input = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
Carbon::setTestNow($input['now']);
$archive = app(FirebaseArchive::class);
$manifest = $archive->manifest($input['directory']);
echo json_encode(app(FirebaseImporter::class)->import($input['directory'], $manifest), JSON_THROW_ON_ERROR).PHP_EOL;
