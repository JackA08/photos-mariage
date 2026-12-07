ALTER TABLE upload_grants ADD COLUMN invalidated_at timestamptz;
CREATE INDEX upload_grants_issued_idx ON upload_grants (created_at DESC);
