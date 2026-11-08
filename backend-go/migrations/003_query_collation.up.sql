-- Only the legacy VARCHAR category filter uses case/accent-insensitive equality.
-- IDs, paths, cursors, and JSON binary comparisons retain their exact C collation.
CREATE COLLATION IF NOT EXISTS comparacel_mysql_ci (provider=icu,locale='und-u-ks-level1',deterministic=false);
CREATE INDEX products_category_legacy ON products((rtrim(category_slug) COLLATE comparacel_mysql_ci),is_active,firebase_id COLLATE "C");
