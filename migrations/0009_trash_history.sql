-- Trash: a deleted song is kept for 30 days as JSON (its row, tags and history) and can be restored.
CREATE TABLE trash (
  id         INTEGER PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  song_id    INTEGER NOT NULL,
  deleted_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  reason     TEXT,
  title      TEXT    NOT NULL,
  artist     TEXT,
  data       TEXT    NOT NULL
);
CREATE INDEX idx_trash_user ON trash(user_id, deleted_at DESC);

-- History: the state of a song before an edit that changed its sheet or main data.
CREATE TABLE song_history (
  id       INTEGER PRIMARY KEY,
  song_id  INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  user_id  TEXT    NOT NULL,
  saved_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  title    TEXT    NOT NULL,
  artist   TEXT,
  body     TEXT    NOT NULL,
  song_key TEXT,
  capo     INTEGER,
  bpm      INTEGER
);
CREATE INDEX idx_history_song ON song_history(song_id, saved_at DESC);
