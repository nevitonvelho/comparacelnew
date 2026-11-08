-- name: BeginFirebaseArchiveImport :one
INSERT INTO firebase_imports(id,checksum,source_project,manifest,created_at)
VALUES(gen_random_uuid(),$1,$2,$3,$4) RETURNING id;
-- name: FindFirebaseArchiveImport :one
SELECT id,created_at,completed_at FROM firebase_imports WHERE checksum=$1;
-- name: FinishFirebaseArchiveImport :exec
UPDATE firebase_imports SET counts=$2,completed_at=$3 WHERE id=$1;
-- name: InsertFirebaseArchiveAccount :exec
INSERT INTO firebase_accounts(uid,payload,import_id) VALUES($1,$2,$3);
-- name: InsertFirebaseArchiveUser :exec
INSERT INTO users(firebase_uid,name,email,email_verified_at,password,disabled,photo_url,firebase_claims,created_at,updated_at)
VALUES($1,$2,$3,$4,NULL,$5,$6,$7,$8,$9);
-- name: InsertFirebaseArchiveObject :exec
INSERT INTO firebase_storage_objects(object_hash,bucket,object_name,generation,local_path,sha256,size_bytes,content_type,payload,import_id)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);
