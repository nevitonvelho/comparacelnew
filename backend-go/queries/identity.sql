-- name: FindIdentityByUID :one
SELECT u.id,u.name,u.email,u.email_verified_at,u.created_at,u.updated_at,
u.firebase_uid,u.disabled,u.photo_url,u.firebase_claims,u.google_subject,a.payload AS archive
FROM users u LEFT JOIN firebase_accounts a ON a.uid=u.firebase_uid WHERE u.firebase_uid=$1;

-- name: FindIdentityByID :one
SELECT u.id,u.name,u.email,u.email_verified_at,u.created_at,u.updated_at,
u.firebase_uid,u.disabled,u.photo_url,u.firebase_claims,u.google_subject,a.payload AS archive
FROM users u LEFT JOIN firebase_accounts a ON a.uid=u.firebase_uid WHERE u.id=$1;

-- name: ListIdentities :many
SELECT u.id,u.name,u.email,u.email_verified_at,u.created_at,u.updated_at,
u.firebase_uid,u.disabled,u.photo_url,u.firebase_claims,u.google_subject,a.payload AS archive
FROM users u LEFT JOIN firebase_accounts a ON a.uid=u.firebase_uid
WHERE u.firebase_uid IS NOT NULL ORDER BY u.id LIMIT 1001 OFFSET $1;

-- name: ReadSession :one
SELECT payload FROM sessions WHERE id=$1 AND last_activity>$2;

-- name: DeleteSession :execrows
DELETE FROM sessions WHERE id=$1 AND payload=$2;

-- name: CreateSession :execrows
INSERT INTO sessions(id,user_id,ip_address,user_agent,payload,last_activity)
VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING;

-- name: ReplaceSession :execrows
UPDATE sessions SET user_id=$2,ip_address=$3,user_agent=$4,payload=$5,last_activity=$6
WHERE id=$1 AND payload=$7;

-- name: TouchSession :execrows
UPDATE sessions SET last_activity=$3,ip_address=$4,user_agent=$5
WHERE id=$1 AND payload=$2;
