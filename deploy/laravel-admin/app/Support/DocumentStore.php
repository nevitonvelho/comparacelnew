<?php

namespace App\Support;

use App\Support\CatalogMatching\MatchingRepository;
use App\Support\FirebaseMigration\FirebaseImporter;
use App\Support\FirebaseMigration\FirebaseValueDecoder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class DocumentStore
{
    public const TIMESTAMP = '__comparacel_timestamp';

    public function path(string $path, bool $collection = false): array
    {
        $parts = explode('/', $path);
        abort_if(strlen($path) > 1500 || count($parts) > 10 || count($parts) % 2 !== ($collection ? 1 : 0), 422);
        foreach ($parts as $part) {
            abort_if($part === '' || in_array($part, ['.', '..'], true) || strlen($part) > 400 || preg_match('/[\x00-\x1f\x7f]/', $part), 422);
        }

        return $parts;
    }

    public function documents(array $paths, ?array $fields = null): array
    {
        abort_if(count($paths) > 200, 422);
        foreach ($paths as $path) {
            $this->path($path);
        }
        $rows = DB::table('firebase_documents')->whereIn('path_hash', array_map(fn ($path) => hash('sha256', $path), $paths))->get()->keyBy('document_path');

        return array_map(fn ($path) => isset($rows[$path]) ? $this->wire($rows[$path], $fields) : ['path' => $path, 'data' => null, 'version' => null], $paths);
    }

    public function query(array $spec, bool $count = false): array
    {
        $collection = $spec['collection'] ?? '';
        $group = ($spec['group'] ?? false) === true;
        $parts = $this->path($collection, true);
        abort_if($group && count($parts) !== 1, 422);
        $root = $parts[0];
        $kind = end($parts);
        $table = ! $group && count($parts) === 1 ? (['products' => 'products'] + FirebaseImporter::TABLES)[$root] ?? null : null;
        if ($group && in_array($kind, ['likedProducts', 'likedComparisons', 'savedComparisons', 'reactions'], true)) {
            $table = $kind === 'reactions' ? 'user_reactions' : 'user_library_entries';
        }
        $builder = DB::table('firebase_documents as archive');
        if ($table) {
            $builder->join($table.' as normalized', 'normalized.source_hash', '=', 'archive.path_hash');
        }
        if ($group) {
            if ($table) {
                $builder->where('normalized.kind', $kind);
            } else {
                abort(422, 'Unsupported collection group.');
            }
        } else {
            $builder->where('archive.collection_hash', hash('sha256', $collection));
        }
        $filters = $spec['filters'] ?? [];
        abort_if(count($filters) > 12, 422);
        foreach ($filters as $filter) {
            $field = $filter['field'] ?? '';
            $operator = $filter['operator'] ?? '';
            $value = $filter['value'] ?? null;
            $sql = $this->expression($field, (bool) $table);
            if ($table === 'products' && in_array($field, ['isActive', 'categorySlug'], true)) {
                abort_unless(in_array($operator, ['==', '!=', '>=', '<=', '>', '<'], true), 422);
                $column = $field === 'isActive' ? 'normalized.is_active' : 'normalized.category_slug';
                $sqlOperator = $operator === '==' ? '=' : ($operator === '!=' ? '<>' : $operator);
                $builder->where($column, $sqlOperator, is_bool($value) ? (int) $value : $value);

                continue;
            }
            if (is_array($value) && isset($value[self::TIMESTAMP])) {
                $value = $value[self::TIMESTAMP];
            }
            if ($operator === 'array-contains') {
                $builder->whereRaw("JSON_CONTAINS($sql, JSON_EXTRACT(?, '$'))", [json_encode($value, JSON_THROW_ON_ERROR)]);
            } elseif ($operator === 'in') {
                abort_unless(is_array($value) && count($value) <= 30 && $value !== [], 422);
                $builder->whereRaw('JSON_UNQUOTE('.$sql.') IN ('.implode(',', array_fill(0, count($value), '?')).')', $value);
            } else {
                abort_unless(in_array($operator, ['==', '!=', '>=', '<=', '>', '<'], true), 422);
                $operator = $operator === '==' ? '=' : ($operator === '!=' ? '<>' : $operator);
                if (is_array($value)) {
                    $builder->whereRaw("$sql $operator JSON_EXTRACT(?, '$')", [json_encode($value, JSON_THROW_ON_ERROR)]);
                } elseif ($value === null) {
                    $builder->whereRaw("($sql IS NULL OR JSON_TYPE($sql) = 'NULL')");
                } elseif (is_bool($value)) {
                    $builder->whereRaw("JSON_UNQUOTE($sql) $operator ?", [$value ? 'true' : 'false']);
                } elseif (is_int($value) || is_float($value)) {
                    $builder->whereRaw("CAST(JSON_UNQUOTE($sql) AS DECIMAL(30,8)) $operator ?", [$value]);
                } else {
                    $builder->whereRaw("BINARY JSON_UNQUOTE($sql) $operator BINARY ?", [$value]);
                }
            }
        }
        $order = $spec['order'] ?? [];
        abort_if(count($order) > 3, 422);
        if (isset($spec['after'])) {
            abort_unless(count($order) === 1 && $order[0]['field'] === '__name__' && is_string($spec['after']), 422);
            $builder->whereRaw('BINARY archive.document_id '.(($order[0]['direction'] ?? 'asc') === 'desc' ? '<' : '>').' BINARY ?', [$spec['after']]);
        }
        $limit = $spec['limit'] ?? null;
        abort_if($limit !== null && (! is_int($limit) || $limit < 1 || $limit > 10000), 422);
        if ($count) {
            $total = $builder->count();

            return ['count' => $limit ? min($total, $limit) : $total];
        }
        foreach ($order as $item) {
            abort_unless(in_array($item['direction'] ?? 'asc', ['asc', 'desc'], true), 422);
            $expression = $this->expression($item['field'], (bool) $table);
            $builder->whereRaw("$expression IS NOT NULL")->orderByRaw('BINARY JSON_UNQUOTE('.$expression.') '.($item['direction'] ?? 'asc'));
        }
        if (! $order) {
            $builder->orderByRaw('BINARY archive.document_id');
        }
        if ($limit) {
            $builder->limit($limit);
        }
        $rows = $builder->select('archive.*')->get();
        $documents = $rows->map(fn ($row) => $this->wire($row, $spec['fields'] ?? null))->all();

        return ['documents' => $documents, 'version' => hash('sha256', json_encode(array_map(fn ($doc) => [$doc['path'], $doc['version']], $documents), JSON_THROW_ON_ERROR))];
    }

    private function expression(string $field, bool $normalized): string
    {
        if ($field === '__name__') {
            return 'JSON_QUOTE(archive.document_id)';
        }
        abort_unless(preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,80}$/D', $field), 422);
        if ($normalized) {
            return 'JSON_EXTRACT(normalized.data, \'$."'.$field.'"\')';
        }
        $values = [];
        foreach (['stringValue', 'integerValue', 'doubleValue', 'booleanValue', 'timestampValue'] as $type) {
            $values[] = 'JSON_EXTRACT(archive.payload, \'$.fields."'.$field.'".'.$type.'\')';
        }

        return 'COALESCE('.implode(',', $values).')';
    }

    private function wire(object $row, ?array $fields = null): array
    {
        $payload = json_decode($row->payload, true, 512, JSON_THROW_ON_ERROR);
        $data = [];
        foreach ($payload['fields'] ?? [] as $key => $value) {
            if ($fields === null || in_array($key, $fields, true)) {
                $data[$key] = $this->decode($value);
            }
        }

        return ['path' => $row->document_path, 'data' => (object) $data, 'version' => hash('sha256', $row->payload)];
    }

    private function decode(array $value): mixed
    {
        if (array_key_exists('timestampValue', $value)) {
            return [self::TIMESTAMP => $value['timestampValue']];
        }
        if (isset($value['mapValue'])) {
            return (object) array_map(fn ($entry) => $this->decode($entry), $value['mapValue']['fields'] ?? []);
        }
        if (isset($value['arrayValue'])) {
            return array_map(fn ($entry) => $this->decode($entry), $value['arrayValue']['values'] ?? []);
        }
        if (isset($value['integerValue'])) {
            return (int) $value['integerValue'];
        }

        return reset($value);
    }

    private function encode(mixed $value): array
    {
        if ($value instanceof \stdClass) {
            $values = get_object_vars($value);
            if (array_keys($values) === [self::TIMESTAMP]) {
                return $this->encode($values);
            }

            return ['mapValue' => ['fields' => array_map(fn ($entry) => $this->encode($entry), $values)]];
        }
        if ($value === null) {
            return ['nullValue' => null];
        }
        if (is_array($value) && array_keys($value) === [self::TIMESTAMP]) {
            abort_unless(is_string($value[self::TIMESTAMP]) && strtotime($value[self::TIMESTAMP]) !== false, 422);

            return ['timestampValue' => $value[self::TIMESTAMP]];
        }
        if (is_bool($value)) {
            return ['booleanValue' => $value];
        }
        if (is_int($value)) {
            return ['integerValue' => (string) $value];
        }
        if (is_float($value)) {
            return ['doubleValue' => $value];
        }
        if (is_string($value)) {
            return ['stringValue' => $value];
        }
        abort_unless(is_array($value), 422);
        if (array_is_list($value)) {
            return ['arrayValue' => ['values' => array_map(fn ($entry) => $this->encode($entry), $value)]];
        }

        return ['mapValue' => ['fields' => array_map(fn ($entry) => $this->encode($entry), $value)]];
    }

    public function commit(array $writes, array $checks): void
    {
        abort_if(count($writes) > 500 || count($checks) > 500, 422);
        $locked = DB::selectOne("SELECT GET_LOCK('comparacel_documents', 10) AS acquired");
        abort_unless((int) $locked->acquired === 1, 503);
        try {
            DB::transaction(function () use ($writes, $checks): void {
                foreach ($checks as $check) {
                    $version = isset($check['query']) ? $this->query($check['query'])['version'] : $this->documents([$check['path']])[0]['version'];
                    if ($version !== ($check['version'] ?? null)) {
                        throw new ConflictHttpException('Data changed during transaction.');
                    }
                }
                foreach ($writes as $write) {
                    $this->write($write);
                }
            }, 3);
        } finally {
            DB::select("SELECT RELEASE_LOCK('comparacel_documents')");
        }
    }

    private function write(array $write): void
    {
        $path = $write['path'] ?? '';
        $parts = $this->path($path);
        $hash = hash('sha256', $path);
        $old = DB::table('firebase_documents')->where('path_hash', $hash)->first();
        $operation = $write['operation'] ?? '';
        abort_unless(in_array($operation, ['set', 'update', 'create', 'delete'], true), 422);
        if (($operation === 'create' && $old) || ($operation === 'update' && ! $old)) {
            throw new ConflictHttpException('Document precondition failed.');
        }
        $table = count($parts) === 2 ? (['products' => 'products'] + FirebaseImporter::TABLES)[$parts[0]] ?? null : null;
        if (count($parts) === 4 && $parts[0] === 'users' && in_array($parts[2], ['likedProducts', 'likedComparisons', 'savedComparisons', 'reactions'], true)) {
            $table = $parts[2] === 'reactions' ? 'user_reactions' : 'user_library_entries';
        }
        if ($operation === 'delete') {
            DB::table('firebase_documents')->where('path_hash', $hash)->delete();
            if ($table) {
                DB::table($table)->where('source_hash', $hash)->delete();
            }

            if ($table === 'products' && Schema::hasTable('catalog_match_products')) {
                app(MatchingRepository::class)->sync(end($parts));
            }

            return;
        }
        $data = $write['data'] ?? [];
        if ($data instanceof \stdClass) {
            $data = get_object_vars($data);
        }
        abort_unless(is_array($data), 422);
        $payload = $old ? json_decode($old->payload, true, 512, JSON_THROW_ON_ERROR) : [];
        $fields = ($operation === 'update' || ($write['merge'] ?? false)) ? ($payload['fields'] ?? []) : [];
        foreach ($data as $key => $value) {
            $fields[$key] = $this->encode($value);
        }
        $payload['fields'] = (object) $fields;
        $payload['name'] ??= 'projects/'.config('firebase.project_id').'/databases/(default)/documents/'.$path;
        $payload['updateTime'] = now()->toISOString();
        $payload['createTime'] ??= $payload['updateTime'];
        $json = json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        abort_if(strlen($json) > 1048576, 413);
        $importId = $old?->import_id ?? DB::table('firebase_imports')->orderByDesc('created_at')->value('id');
        abort_unless($importId, 503, 'Initial data import required.');
        $collection = implode('/', array_slice($parts, 0, -1));
        $owner = $parts[0] === 'users' && count($parts) > 2 ? $parts[1] : null;
        DB::table('firebase_documents')->updateOrInsert(['path_hash' => $hash], [
            'document_path' => $path, 'collection_path' => $collection, 'collection_hash' => hash('sha256', $collection),
            'root_collection' => $parts[0], 'document_id' => end($parts), 'owner_uid' => $owner,
            'payload' => $json, 'import_id' => $importId,
        ]);
        if ($table) {
            $decoded = (new FirebaseValueDecoder)->fields($fields);
            $row = ['firebase_id' => end($parts), 'owner_uid' => $owner, 'data' => json_encode($decoded, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)];
            if ($table === 'products') {
                $row += ['name' => $decoded->name ?? '', 'category_slug' => $decoded->categorySlug ?? null,
                    'is_active' => ($decoded->isActive ?? false) === true, 'best_price_cents' => $decoded->bestPriceCents ?? null, 'image_url' => $decoded->imageUrl ?? null];
            }
            if (in_array($table, ['user_library_entries', 'user_reactions'], true)) {
                $row['kind'] = $parts[2];
            }
            DB::table($table)->updateOrInsert(['source_hash' => $hash], $row);
            if ($table === 'products' && Schema::hasTable('catalog_match_products')) {
                app(MatchingRepository::class)->sync(end($parts));
            }
        }
    }
}
