CREATE TABLE gallery_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  opens_at timestamptz NOT NULL
    DEFAULT TIMESTAMPTZ '2027-01-01 08:00:00+01',
  opened_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO gallery_settings (id, opens_at)
VALUES (1, TIMESTAMPTZ '2027-01-01 08:00:00+01')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key uuid NOT NULL UNIQUE,
  request_fingerprint_sha256 char(64) NOT NULL
    CHECK (request_fingerprint_sha256 ~ '^[0-9a-f]{64}$'),
  guest_first_name text NOT NULL CHECK (length(guest_first_name) BETWEEN 1 AND 100),
  guest_last_name text NOT NULL CHECK (length(guest_last_name) BETWEEN 1 AND 100),
  guest_search_key text NOT NULL CHECK (length(trim(guest_search_key)) > 0),
  original_object_key text UNIQUE,
  consultation_object_key text UNIQUE,
  consultation_version smallint CHECK (consultation_version IS NULL OR consultation_version > 0),
  thumbnail_object_key text UNIQUE,
  thumbnail_version smallint CHECK (thumbnail_version IS NULL OR thumbnail_version > 0),
  original_sha256 char(64)
    CHECK (original_sha256 IS NULL OR original_sha256 ~ '^[0-9a-f]{64}$'),
  original_size_bytes bigint
    CHECK (original_size_bytes IS NULL OR original_size_bytes > 0),
  original_mime_type text
    CHECK (original_mime_type IS NULL OR length(trim(original_mime_type)) > 0),
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'stored', 'processing', 'ready', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  original_stored_at timestamptz,
  processing_lease_expires_at timestamptz,
  processing_attempts integer NOT NULL DEFAULT 0
    CHECK (processing_attempts >= 0),
  upload_expires_at timestamptz,
  CHECK (
    (width IS NULL AND height IS NULL) OR
    (width IS NOT NULL AND height IS NOT NULL)
  ),
  CHECK (
    (
      original_object_key IS NULL AND original_sha256 IS NULL AND
      original_size_bytes IS NULL AND original_mime_type IS NULL AND
      original_stored_at IS NULL
    ) OR (
      original_object_key IS NOT NULL AND original_sha256 IS NOT NULL AND
      original_size_bytes IS NOT NULL AND original_mime_type IS NOT NULL AND
      original_stored_at IS NOT NULL
    )
  ),
  CHECK (
    (consultation_object_key IS NULL AND consultation_version IS NULL) OR
    (consultation_object_key IS NOT NULL AND consultation_version IS NOT NULL)
  ),
  CHECK (
    (thumbnail_object_key IS NULL AND thumbnail_version IS NULL) OR
    (thumbnail_object_key IS NOT NULL AND thumbnail_version IS NOT NULL)
  ),
  CHECK (
    status NOT IN ('stored', 'processing', 'ready') OR
    (
      original_object_key IS NOT NULL AND original_sha256 IS NOT NULL AND
      original_size_bytes IS NOT NULL AND original_mime_type IS NOT NULL AND
      original_stored_at IS NOT NULL
    )
  ),
  CHECK (
    status <> 'reserved' OR original_object_key IS NULL
  ),
  CHECK (
    (status = 'processing' AND processing_lease_expires_at IS NOT NULL) OR
    (status <> 'processing' AND processing_lease_expires_at IS NULL)
  ),
  CHECK (status <> 'processing' OR processing_attempts > 0),
  CHECK (
    status <> 'ready' OR (
      width IS NOT NULL AND height IS NOT NULL AND
      consultation_object_key IS NOT NULL AND consultation_version IS NOT NULL AND
      thumbnail_object_key IS NOT NULL AND thumbnail_version IS NOT NULL
    )
  ),
  CHECK (
    status = 'ready' OR (
      consultation_object_key IS NULL AND consultation_version IS NULL AND
      thumbnail_object_key IS NULL AND thumbnail_version IS NULL
    )
  )
);

CREATE FUNCTION enforce_photo_state_transition() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.idempotency_key IS DISTINCT FROM NEW.idempotency_key OR
     OLD.request_fingerprint_sha256 IS DISTINCT FROM NEW.request_fingerprint_sha256 OR
     OLD.guest_first_name IS DISTINCT FROM NEW.guest_first_name OR
     OLD.guest_last_name IS DISTINCT FROM NEW.guest_last_name OR
     OLD.guest_search_key IS DISTINCT FROM NEW.guest_search_key OR
     OLD.created_at IS DISTINCT FROM NEW.created_at THEN
    RAISE EXCEPTION 'Photo identity fields are immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status AND NOT (
    (OLD.status = 'reserved' AND NEW.status IN ('stored', 'rejected')) OR
    (OLD.status = 'stored' AND NEW.status IN ('processing', 'rejected')) OR
    (OLD.status = 'processing' AND NEW.status IN ('stored', 'ready', 'rejected'))
  ) THEN
    RAISE EXCEPTION 'Invalid photo state transition: % -> %.',
      OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;

  IF OLD.original_object_key IS NOT NULL AND (
    OLD.original_object_key IS DISTINCT FROM NEW.original_object_key OR
    OLD.original_sha256 IS DISTINCT FROM NEW.original_sha256 OR
    OLD.original_size_bytes IS DISTINCT FROM NEW.original_size_bytes OR
    OLD.original_mime_type IS DISTINCT FROM NEW.original_mime_type OR
    OLD.original_stored_at IS DISTINCT FROM NEW.original_stored_at
  ) THEN
    RAISE EXCEPTION 'Stored original metadata is immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.consultation_object_key IS NOT NULL AND (
    OLD.consultation_object_key IS DISTINCT FROM NEW.consultation_object_key OR
    OLD.consultation_version IS DISTINCT FROM NEW.consultation_version
  ) THEN
    RAISE EXCEPTION 'Consultation derivative metadata is immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.thumbnail_object_key IS NOT NULL AND (
    OLD.thumbnail_object_key IS DISTINCT FROM NEW.thumbnail_object_key OR
    OLD.thumbnail_version IS DISTINCT FROM NEW.thumbnail_version
  ) THEN
    RAISE EXCEPTION 'Thumbnail derivative metadata is immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.processing_attempts < OLD.processing_attempts THEN
    RAISE EXCEPTION 'Processing attempts cannot decrease.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER photos_state_transition_guard
  BEFORE UPDATE ON photos
  FOR EACH ROW
  EXECUTE FUNCTION enforce_photo_state_transition();

CREATE INDEX photos_ready_newest_idx
  ON photos (created_at DESC, id DESC)
  WHERE status = 'ready';

CREATE INDEX photos_ready_guest_idx
  ON photos (guest_search_key, created_at DESC, id DESC)
  WHERE status = 'ready';

CREATE TABLE admin_sessions (
  token_hash char(64) PRIMARY KEY
    CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX admin_sessions_expiry_idx
  ON admin_sessions (expires_at)
  WHERE revoked_at IS NULL;
