-- Setlists: an ordered list of songs, each with its own transposition and capo. The song itself is
-- never changed by what a setlist says about it (values are copied when the song is added).
CREATE TABLE setlists (
  id         INTEGER PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  notes      TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_setlists_user ON setlists(user_id, updated_at DESC);

CREATE TABLE setlist_items (
  id         INTEGER PRIMARY KEY,
  setlist_id INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  transpose  INTEGER NOT NULL DEFAULT 0,
  capo       INTEGER,
  note       TEXT
);
CREATE INDEX idx_setlist_items ON setlist_items(setlist_id, position);
CREATE INDEX idx_setlist_items_song ON setlist_items(song_id);
