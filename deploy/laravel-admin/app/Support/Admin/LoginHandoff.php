<?php

namespace App\Support\Admin;

use App\Models\User;
use App\Support\DocumentStore;

class LoginHandoff
{
    public function __construct(private DocumentStore $documents, private AdminAccess $access) {}

    public function issue(User $user, string $nonce): string
    {
        $ticket = bin2hex(random_bytes(32));
        $this->documents->commit([['path' => 'adminLoginTickets/'.hash('sha256', $ticket), 'operation' => 'create', 'data' => ['uid' => $user->firebase_uid, 'nonceHash' => hash('sha256', $nonce), 'origin' => config('admin.management_url'), 'expires' => time() + 90]]], []);

        return $ticket;
    }

    public function consume(string $ticket, string $nonce): User
    {
        abort_unless(preg_match('/^[a-f0-9]{64}$/', $ticket) && preg_match('/^[a-f0-9]{64}$/', $nonce), 401, 'Login expirado.');
        $path = 'adminLoginTickets/'.hash('sha256', $ticket);
        $document = $this->documents->documents([$path])[0];
        $data = $document['data'];
        abort_unless($data && ($data->expires ?? 0) >= time() && ($data->origin ?? '') === config('admin.management_url') && hash_equals($data->nonceHash ?? '', hash('sha256', $nonce)), 401, 'Login inválido ou expirado.');
        $user = User::where('firebase_uid', $data->uid)->first();
        abort_unless($user && $this->access->resolve($user)['role'] !== 'user', 403, 'Conta sem acesso ao painel.');
        $this->documents->commit([['path' => $path, 'operation' => 'delete']], [['path' => $path, 'version' => $document['version']]]);

        return $user;
    }
}
