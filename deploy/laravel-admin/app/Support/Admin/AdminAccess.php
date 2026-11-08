<?php

namespace App\Support\Admin;

use App\Models\User;
use App\Support\Auth\UserIdentity;
use App\Support\DocumentStore;

class AdminAccess
{
    public const PERMISSIONS = ['products.view', 'products.create', 'products.edit', 'products.delete', 'seo.manage', 'blog.manage', 'import.manage', 'categories.manage', 'brands.manage', 'stores.manage', 'audit.view'];

    public function __construct(private UserIdentity $identity, private DocumentStore $documents) {}

    public function resolve(?User $user): array
    {
        $denied = ['role' => 'user', 'owner' => false, 'permissions' => []];
        if (! $user || $user->disabled || ! $user->firebase_uid) {
            return $denied;
        }
        $identity = $this->identity->record($user);
        if (! $identity['emailVerified'] || ! in_array('google.com', array_column($identity['providerData'], 'providerId'), true)) {
            return $denied;
        }
        if (($identity['customClaims']['admin'] ?? false) === true || in_array(strtolower($user->email ?? ''), config('admin.emails', []), true)) {
            return ['role' => 'administrator', 'owner' => true, 'permissions' => self::PERMISSIONS];
        }
        $record = $this->documents->documents(['adminUserAccess/'.$user->firebase_uid])[0]['data'];
        $data = $record ? json_decode(json_encode($record, JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR) : [];
        if (($data['role'] ?? '') === 'administrator') {
            return ['role' => 'administrator', 'owner' => false, 'permissions' => self::PERMISSIONS];
        }
        $permissions = ($data['role'] ?? '') === 'employee' && is_array($data['permissions'] ?? null) ? array_values(array_intersect(self::PERMISSIONS, $data['permissions'])) : [];

        return ['role' => $permissions ? 'employee' : 'user', 'owner' => false, 'permissions' => $permissions];
    }

    public function allows(array $access, string $permission): bool
    {
        return $permission === 'users.manage' ? $access['role'] === 'administrator' : in_array($permission, $access['permissions'], true);
    }
}
