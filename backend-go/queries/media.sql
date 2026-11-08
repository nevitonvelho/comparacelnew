-- name: FindMedia :one
SELECT object_hash,local_path,content_type,size_bytes,sha256,object_name FROM firebase_storage_objects WHERE object_hash=$1;
-- name: MapMedia :many
SELECT object_name,object_hash FROM firebase_storage_objects WHERE object_name=ANY($1::text[]) AND object_name LIKE 'products/%' ORDER BY object_hash COLLATE "C";
-- name: FindMediaByName :one
SELECT object_hash,sha256 FROM firebase_storage_objects WHERE object_name=$1 ORDER BY object_hash COLLATE "C" LIMIT 1;
-- name: InsertMedia :exec
INSERT INTO firebase_storage_objects(object_hash,bucket,object_name,generation,local_path,sha256,size_bytes,content_type,payload,import_id)
VALUES($1,'local',$2,'1',$3,$4,$5,$6,'{}',$7);
