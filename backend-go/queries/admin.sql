-- name: CountAdminProducts :one
SELECT count(*) FROM products WHERE (data->>'mergedInto' IS NULL OR data->>'mergedInto'='')
AND ($1::text='' OR name COLLATE comparacel_mysql_ci LIKE $1 ESCAPE '\')
AND ($2::text='' OR is_active=($2='active'))
AND ($3::text='' OR rtrim(category_slug) COLLATE comparacel_mysql_ci=rtrim($3) COLLATE comparacel_mysql_ci)
-- $4: maximum filled specs (negative disables the spec sheet filter).
AND ($4::integer<0 OR (SELECT count(*)::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(data->'specs')='array' THEN data->'specs' ELSE '[]'::jsonb END) AS s(v) WHERE COALESCE(NULLIF(btrim(v->>'display'),''),NULLIF(btrim(v->>'value_text'),''),v->>'value_number',v->>'value_bool') NOT IN ('—','-'))<=$4);

-- name: ListAdminProducts :many
SELECT firebase_id,name,category_slug,is_active,best_price_cents,image_url,(SELECT count(*)::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(data->'specs')='array' THEN data->'specs' ELSE '[]'::jsonb END) AS s(v) WHERE COALESCE(NULLIF(btrim(v->>'display'),''),NULLIF(btrim(v->>'value_text'),''),v->>'value_number',v->>'value_bool') NOT IN ('—','-')) AS spec_count FROM products
WHERE (data->>'mergedInto' IS NULL OR data->>'mergedInto'='')
AND ($1::text='' OR name COLLATE comparacel_mysql_ci LIKE $1 ESCAPE '\')
AND ($2::text='' OR is_active=($2='active'))
AND ($3::text='' OR rtrim(category_slug) COLLATE comparacel_mysql_ci=rtrim($3) COLLATE comparacel_mysql_ci)
AND ($7::integer<0 OR (SELECT count(*)::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(data->'specs')='array' THEN data->'specs' ELSE '[]'::jsonb END) AS s(v) WHERE COALESCE(NULLIF(btrim(v->>'display'),''),NULLIF(btrim(v->>'value_text'),''),v->>'value_number',v->>'value_bool') NOT IN ('—','-'))<=$7)
ORDER BY CASE WHEN $4::boolean THEN name END COLLATE comparacel_mysql_ci,source_hash COLLATE "C"
LIMIT $5::integer OFFSET $6::bigint;

-- name: AdminPriceProducts :many
SELECT firebase_id,name,data FROM products WHERE (data->>'mergedInto' IS NULL OR data->>'mergedInto'='') ORDER BY source_hash COLLATE "C";

-- name: AdminProductStatistics :one
SELECT count(*) AS total,count(*) FILTER(WHERE is_active) AS active,
count(*) FILTER(WHERE image_url IS NULL OR image_url='') AS no_image,
count(*) FILTER(WHERE best_price_cents IS NULL OR best_price_cents<=0) AS no_price,
COALESCE(sum(CASE jsonb_typeof(data->'offers') WHEN 'array' THEN jsonb_array_length(data->'offers') WHEN 'object' THEN (SELECT count(*) FROM jsonb_object_keys(data->'offers')) WHEN 'null' THEN 1 ELSE CASE WHEN data ? 'offers' THEN 1 ELSE 0 END END),0)::bigint AS offers
FROM products WHERE data->>'mergedInto' IS NULL OR data->>'mergedInto'='';

-- name: AdminViewStatistics :one
WITH views AS (
 SELECT firebase_id,mod(mod(COALESCE(substring(data->>'views' FROM '^[[:space:]]*[+-]?[0-9]+'),'0')::numeric,18446744073709551616)+18446744073709551616,18446744073709551616) AS value FROM page_stats
)
SELECT LEAST(COALESCE(sum(value) FILTER(WHERE firebase_id LIKE 'product:%'),0),9223372036854775807)::bigint AS products,
LEAST(COALESCE(sum(value) FILTER(WHERE firebase_id LIKE 'comparison:%'),0),9223372036854775807)::bigint AS comparisons FROM views;

-- name: AdminPopularProducts :many
WITH popular AS (
 SELECT substring(firebase_id FROM 9) AS id,source_hash,mod(mod(COALESCE(substring(data->>'views' FROM '^[[:space:]]*[+-]?[0-9]+'),'0')::numeric,18446744073709551616)+18446744073709551616,18446744073709551616) AS views FROM page_stats
 WHERE firebase_id LIKE 'product:%' ORDER BY views DESC,source_hash COLLATE "C" LIMIT 100
)
SELECT p.firebase_id,p.name,p.image_url,p.is_active,LEAST(popular.views,9223372036854775807)::bigint AS views FROM popular JOIN products p ON p.firebase_id=popular.id
WHERE popular.views>0 AND (p.data->>'mergedInto' IS NULL OR p.data->>'mergedInto'='') ORDER BY popular.views DESC,popular.source_hash COLLATE "C" LIMIT 10;

-- name: AdminUserStatistics :one
SELECT count(*) AS total,count(*) FILTER(WHERE NOT disabled) AS enabled FROM users;
