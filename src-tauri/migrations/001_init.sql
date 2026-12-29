CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Watch history and "continue watching". season/episode are 0 for films.
CREATE TABLE IF NOT EXISTS progress (
  media_type TEXT NOT NULL,
  tmdb_id    INTEGER NOT NULL,
  season     INTEGER NOT NULL DEFAULT 0,
  episode    INTEGER NOT NULL DEFAULT 0,
  position   REAL NOT NULL,
  duration   REAL NOT NULL,
  title      TEXT NOT NULL,
  poster     TEXT,
  backdrop   TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (media_type, tmdb_id, season, episode)
);

CREATE TABLE IF NOT EXISTS favorites (
  media_type TEXT NOT NULL,
  tmdb_id    INTEGER NOT NULL,
  title      TEXT NOT NULL,
  poster     TEXT,
  backdrop   TEXT,
  added_at   INTEGER NOT NULL,
  PRIMARY KEY (media_type, tmdb_id)
);

CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL);
