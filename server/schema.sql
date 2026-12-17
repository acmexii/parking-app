CREATE TABLE IF NOT EXISTS spaces (
  id    TEXT PRIMARY KEY,
  floor TEXT NOT NULL,
  zone  TEXT NOT NULL,
  no    INTEGER NOT NULL,
  type  TEXT NOT NULL,
  row   INTEGER NOT NULL,
  col   INTEGER NOT NULL,
  dist  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
  emp_no       TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  pw_hash      TEXT NOT NULL,
  must_change  INTEGER NOT NULL DEFAULT 1,
  failed       INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  emp_no     TEXT NOT NULL REFERENCES employees(emp_no) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id     TEXT NOT NULL REFERENCES spaces(id),
  date         TEXT NOT NULL,
  start        INTEGER NOT NULL CHECK (start BETWEEN 0 AND 23),
  "end"        INTEGER NOT NULL CHECK ("end" BETWEEN 1 AND 24),
  name         TEXT NOT NULL,
  plate        TEXT NOT NULL,
  emp_no       TEXT NOT NULL REFERENCES employees(emp_no),
  created_at   TEXT NOT NULL,
  cancelled_at TEXT,
  CHECK ("end" > start)
);
CREATE INDEX IF NOT EXISTS reservations_owner ON reservations(emp_no, date);

-- 한 자리의 한 시간 칸은 하나만 존재할 수 있다. 겹침 차단은 이 제약이 책임진다.
CREATE TABLE IF NOT EXISTS reservation_hours (
  space_id       TEXT NOT NULL,
  date           TEXT NOT NULL,
  hour           INTEGER NOT NULL,
  reservation_id INTEGER NOT NULL REFERENCES reservations(id),
  PRIMARY KEY (space_id, date, hour)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  at             TEXT NOT NULL,
  emp_no         TEXT NOT NULL,
  action         TEXT NOT NULL CHECK (action IN ('reserve', 'cancel')),
  reservation_id INTEGER NOT NULL,
  space_id       TEXT NOT NULL,
  date           TEXT NOT NULL,
  start          INTEGER NOT NULL,
  "end"          INTEGER NOT NULL
);

CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
