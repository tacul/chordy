-- Alternative sheets of one song (another key, another capo, another transcription). The song row
-- itself is the default version; these are the others. Merging songs keeps the other sheets here.
CREATE TABLE song_versions (
  id         INTEGER PRIMARY KEY,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  label      TEXT,
  body       TEXT    NOT NULL,
  song_key   TEXT,
  capo       INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_song_versions_song ON song_versions(song_id, created_at);
