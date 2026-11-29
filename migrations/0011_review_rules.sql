-- Import review: songs the user has looked at and accepted as they are.
CREATE TABLE review_ok (
  song_id     INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
  user_id     TEXT    NOT NULL,
  reviewed_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

-- Smart tags: "when all conditions hold, add this tag". Rules only ever add tags.
CREATE TABLE tag_rules (
  id         INTEGER PRIMARY KEY,
  user_id    TEXT    NOT NULL,
  tag        TEXT    NOT NULL,
  conditions TEXT    NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_tag_rules_user ON tag_rules(user_id);

-- Artist lookup: what the open lyrics service said about a song, so it is asked only once.
CREATE TABLE artist_checks (
  song_id    INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
  user_id    TEXT    NOT NULL,
  checked_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  status     TEXT    NOT NULL,
  result     TEXT
);
