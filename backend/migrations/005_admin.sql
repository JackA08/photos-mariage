CREATE TABLE admin_login_window (
  id smallint PRIMARY KEY CHECK (id = 1),
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 20)
);

CREATE TABLE admin_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  action text NOT NULL CHECK (action IN ('login', 'logout', 'schedule', 'open', 'lock')),
  opens_at timestamptz,
  forced_locked boolean
);
