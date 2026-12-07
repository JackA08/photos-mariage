ALTER TABLE photos ADD COLUMN processing_error text;
ALTER TABLE photos ADD COLUMN processing_retry_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX photos_pending_processing_idx ON photos (processing_retry_at, created_at, id)
  WHERE status = 'stored';
CREATE INDEX photos_processing_lease_idx ON photos (processing_lease_expires_at)
  WHERE status = 'processing';
