-- name: GetDocuments :many
SELECT document_path,payload_raw,version FROM firebase_documents WHERE path_hash=ANY($1::text[]);
-- name: GetDocumentForWrite :one
SELECT payload_raw,version,import_id FROM firebase_documents WHERE path_hash=$1;
-- name: DeleteDocument :exec
DELETE FROM firebase_documents WHERE path_hash=$1;
-- name: LatestImport :one
SELECT id FROM firebase_imports ORDER BY created_at DESC,id LIMIT 1;
-- name: UpsertDocument :exec
INSERT INTO firebase_documents(path_hash,document_path,collection_path,collection_hash,root_collection,document_id,owner_uid,payload_raw,payload,data,version,import_id)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
ON CONFLICT(path_hash) DO UPDATE SET payload_raw=excluded.payload_raw,payload=excluded.payload,data=excluded.data,version=excluded.version;
-- name: JournalChange :one
INSERT INTO change_journal(document_path,operation,payload_raw,version) VALUES($1,$2,$3,$4) RETURNING sequence;
-- name: InsertImportedDocument :exec
INSERT INTO firebase_documents(path_hash,document_path,collection_path,collection_hash,root_collection,document_id,owner_uid,payload_raw,payload,data,version,import_id)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12);
