-- name: MatchingProducts :many
SELECT p.firebase_id,p.source_hash,p.data,COALESCE(b.data->>'name','')::text AS brand_name
FROM products p LEFT JOIN brands b ON b.source_hash=encode(sha256(convert_to('brands/'||COALESCE(p.data->>'brandId',p.data->>'brand',''),'UTF8')),'hex')
WHERE p.source_hash=ANY($1::text[]) ORDER BY p.firebase_id COLLATE "C";

-- name: DeleteMatchingKeys :exec
DELETE FROM catalog_match_keys WHERE product_hash=$1;

-- name: DeleteMatchingProduct :exec
DELETE FROM catalog_match_products WHERE product_hash=$1;

-- name: UpsertMatchingProduct :exec
INSERT INTO catalog_match_products(product_hash,product_id,title,category,brand,identity,updated_at)
VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(product_hash) DO UPDATE SET
product_id=excluded.product_id,title=excluded.title,category=excluded.category,
brand=excluded.brand,identity=excluded.identity,updated_at=excluded.updated_at;

-- name: UpsertMatchingKey :exec
INSERT INTO catalog_match_keys(id,lookup_hash,product_hash,kind) VALUES($1,$2,$3,$4)
ON CONFLICT(id) DO UPDATE SET lookup_hash=excluded.lookup_hash,product_hash=excluded.product_hash,kind=excluded.kind;

-- name: LookupMatchingProducts :many
SELECT p.product_id FROM catalog_match_keys k JOIN catalog_match_products p ON p.product_hash=k.product_hash
WHERE k.lookup_hash=$1 ORDER BY p.product_id COLLATE "C";

-- name: MatchingLocalCandidates :many
SELECT product_id FROM catalog_match_products WHERE
($1::text='' OR category=$1) AND
((cardinality($2::text[])>0 AND EXISTS(SELECT 1 FROM unnest($2::text[]) word WHERE title ILIKE '%'||word||'%')) OR
(cardinality($2::text[])=0 AND $3::text<>'' AND brand=$3))
ORDER BY product_id COLLATE "C" LIMIT $4;

-- name: RecordMatchingDecision :exec
INSERT INTO catalog_match_decisions(id,listing_hash,source,external_id,status,product_id,score,details,created_at)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9);

-- name: UpsertMatchingReview :exec
INSERT INTO catalog_match_reviews(listing_hash,decision_id,status,capture,decision,created_at,updated_at)
VALUES($1,$2,'pending',$3,$4,$5,$5) ON CONFLICT(listing_hash) DO UPDATE SET
decision_id=excluded.decision_id,status='pending',capture=excluded.capture,decision=excluded.decision,updated_at=excluded.updated_at;

-- name: ResolveMatchingReview :exec
UPDATE catalog_match_reviews SET status='resolved',decision_id=$2,decision=$3,updated_at=$4 WHERE listing_hash=$1;

-- name: PendingMatchingReviews :many
SELECT * FROM catalog_match_reviews WHERE status='pending' ORDER BY created_at,listing_hash COLLATE "C" LIMIT 25 OFFSET $1::bigint;

-- name: CountMatchingReviews :one
SELECT count(*) FROM catalog_match_reviews WHERE status='pending';

-- name: PendingAdminMatchingReviews :many
SELECT * FROM catalog_match_reviews WHERE status='pending' ORDER BY created_at,listing_hash COLLATE "C" LIMIT 20 OFFSET $1::bigint;

-- name: FindPendingMatchingReview :one
SELECT * FROM catalog_match_reviews WHERE listing_hash=$1 AND status='pending';

-- name: ApproveMatchingReview :execrows
UPDATE catalog_match_reviews SET status='approved',decision=$3,updated_at=$4
WHERE listing_hash=$1 AND decision_id=$2 AND status='pending';
