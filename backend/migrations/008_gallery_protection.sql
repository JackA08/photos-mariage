ALTER TABLE photos ADD COLUMN IF NOT EXISTS hidden_at timestamptz,
  ADD COLUMN IF NOT EXISTS withdrawal_nonce uuid NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE IF NOT EXISTS archive_runs (
  id uuid PRIMARY KEY,
  verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  photo_count integer NOT NULL CHECK (photo_count >= 0),
  total_bytes bigint NOT NULL CHECK (total_bytes >= 0)
);
CREATE TABLE IF NOT EXISTS archived_photos (
  photo_id uuid PRIMARY KEY REFERENCES photos(id),
  run_id uuid NOT NULL REFERENCES archive_runs(id)
);
CREATE TABLE IF NOT EXISTS visibility_audit (
  photo_id uuid NOT NULL REFERENCES photos(id),
  action text NOT NULL CHECK (action IN ('withdraw','restore')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS photos_archive_cutoff ON photos(original_stored_at)
  WHERE original_stored_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS archive_health (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  healthy boolean NOT NULL
);
INSERT INTO archive_health(healthy) VALUES(false) ON CONFLICT DO NOTHING;
