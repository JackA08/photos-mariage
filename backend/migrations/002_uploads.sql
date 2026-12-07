ALTER TABLE photos
  ADD COLUMN original_file_name text CHECK (length(original_file_name) BETWEEN 1 AND 255),
  ADD COLUMN expected_sha256 char(64) CHECK (expected_sha256 ~ '^[0-9a-f]{64}$'),
  ADD COLUMN expected_size_bytes bigint CHECK (expected_size_bytes > 0),
  ADD COLUMN expected_mime_type text,
  ADD COLUMN legacy_compressed boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT reservations_have_complete_metadata CHECK (
    num_nonnulls(original_file_name, expected_sha256, expected_size_bytes, expected_mime_type) IN (0, 4)
  );

CREATE TABLE upload_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id uuid NOT NULL REFERENCES photos(id),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX upload_grants_current_idx ON upload_grants (photo_id, expires_at DESC);
CREATE INDEX upload_grants_cleanup_idx ON upload_grants (expires_at);
CREATE INDEX photos_reservation_rate_idx ON photos (created_at DESC);
