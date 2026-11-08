<?php

namespace App\Support\CatalogMatching;

use RuntimeException;
use Symfony\Component\Process\Process;

class PythonMatcher
{
    public static function run(array $payload): array
    {
        $process = new Process(['/usr/bin/python3', base_path('services/product-matching/compare_images.py')], base_path());
        $process->setInput(json_encode($payload, JSON_THROW_ON_ERROR));
        $process->setTimeout(1.5);
        $process->mustRun();
        $output = $process->getOutput();
        if (strlen($output) > 100000) {
            throw new RuntimeException('Python matching response exceeded limit.');
        }

        return json_decode($output, true, 32, JSON_THROW_ON_ERROR);
    }
}
