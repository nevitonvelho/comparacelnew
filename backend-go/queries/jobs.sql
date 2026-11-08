-- name: EnqueueJob :one
INSERT INTO worker_jobs(kind,idempotency_key,payload,max_attempts)
VALUES($1,$2,$3,$4) ON CONFLICT(idempotency_key) DO UPDATE SET idempotency_key=excluded.idempotency_key
WHERE worker_jobs.kind=excluded.kind AND worker_jobs.payload=excluded.payload AND worker_jobs.max_attempts=excluded.max_attempts
RETURNING id;
-- name: JobByIdempotencyKey :one
SELECT id,kind,payload,max_attempts FROM worker_jobs WHERE idempotency_key=$1;
-- name: LockJobKey :exec
SELECT pg_advisory_xact_lock(hashtextextended($1::text,0));
-- name: ClaimJob :one
WITH candidate AS (
 SELECT id FROM worker_jobs WHERE kind=ANY($1::text[]) AND attempts<max_attempts
 AND ((status='pending' AND available_at<=now()) OR (status='running' AND lease_until<now()))
 ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1
)
UPDATE worker_jobs SET status='running',attempts=attempts+1,lease_token=$2,lease_until=now()+make_interval(secs=>$3::integer)
WHERE id IN(SELECT id FROM candidate) RETURNING *;
-- name: FinishJob :execrows
UPDATE worker_jobs SET status='done',completed_at=now(),lease_until=NULL,lease_token=NULL
WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now();
-- name: RetryJob :execrows
UPDATE worker_jobs SET status=CASE WHEN attempts>=max_attempts THEN 'failed' ELSE 'pending' END,
 available_at=now()+make_interval(secs=>$3::integer),last_error=$4,lease_until=NULL,lease_token=NULL
WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now();
-- name: ReapExhaustedJobs :exec
UPDATE worker_jobs SET status='failed',last_error='lease exhausted',lease_token=NULL,lease_until=NULL
WHERE status='running' AND lease_until<now() AND attempts>=max_attempts;
