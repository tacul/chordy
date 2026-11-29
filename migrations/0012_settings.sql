-- Per-user settings (integrations, retention). Secrets are stored encrypted (see src/lib/settings.js).
CREATE TABLE user_settings (
  user_id TEXT NOT NULL,
  key     TEXT NOT NULL,
  value   TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- What the lyric search (Musixmatch) answered for a song, so it is asked only once.
CREATE TABLE artist_checks_lyrics (
  song_id    INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
  user_id    TEXT    NOT NULL,
  checked_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  status     TEXT    NOT NULL,
  result     TEXT
);
