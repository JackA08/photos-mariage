-- Separate ledger: local archive attestations from 008 never certify an S3 version.
CREATE OR REPLACE FUNCTION gallery_time() RETURNS timestamptz
LANGUAGE sql STABLE AS $$ SELECT statement_timestamp() $$;

CREATE TABLE IF NOT EXISTS backup_runs (
  id uuid PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  audit_due boolean NOT NULL,
  copied_bytes bigint NOT NULL DEFAULT 0,
  verified integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  pending integer,
  outcome text NOT NULL DEFAULT 'running'
);

CREATE TABLE IF NOT EXISTS backup_lease (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  holder uuid,
  expires_at timestamptz
);
INSERT INTO backup_lease DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS s3_backups (
  photo_id uuid PRIMARY KEY REFERENCES photos(id),
  bucket text NOT NULL,
  object_key text NOT NULL,
  version_id text,
  digest text,
  bytes bigint,
  protection text,
  retain_until timestamptz,
  verified_at timestamptz,
  checked_at timestamptz,
  previously_public boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_error text,
  run_id uuid NOT NULL REFERENCES backup_runs(id),
  CHECK (verified_at IS NULL OR (
    version_id IS NOT NULL AND version_id NOT IN ('','null')
    AND digest IS NOT NULL AND digest ~ '^[0-9a-f]{64}$'
    AND bytes IS NOT NULL AND bytes > 0
    AND protection IS NOT NULL AND (protection = 'VERSIONED' OR
      (protection = 'COMPLIANCE' AND retain_until IS NOT NULL AND retain_until > verified_at))
  ))
);
