-- Destructive reversal is intentionally not automated. Restore a validated
-- backup in an isolated database; production rollback requires delta replay.
DO $$ BEGIN RAISE EXCEPTION 'Refusing destructive down migration; use the rollback runbook'; END $$;
