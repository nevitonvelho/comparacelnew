-- Keys are populated by the snapshot importer/audit command after checking
-- Unicode email conflicts. Never resolve different identities by email alone.
CREATE TABLE identity_email_keys (
 email_key text COLLATE "C" PRIMARY KEY,
 user_id bigint UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE identity_journal (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id bigint NOT NULL, operation text NOT NULL CHECK(operation IN ('create','update')),
 changed_at timestamptz NOT NULL DEFAULT now()
);
