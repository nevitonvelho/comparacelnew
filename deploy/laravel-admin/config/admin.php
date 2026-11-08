<?php

return [
    'management_url' => env('ADMIN_MANAGEMENT_URL', 'https://gerencia.comparacel.com.br'),
    'service_url' => env('ADMIN_SERVICE_URL', 'http://127.0.0.1:3011'),
    'service_token' => env('ADMIN_SERVICE_TOKEN'),
    'enabled' => env('ADMIN_MVC_ENABLED', false),
    'emails' => array_values(array_filter(array_map('trim', explode(',', strtolower(env('ADMIN_EMAILS', '')))))),
    'frontend_url' => env('ADMIN_FRONTEND_URL', 'https://comparacel.com.br'),
];
