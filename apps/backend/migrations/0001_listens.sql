-- Kiku stores one person's listening history. The owner is configuration,
-- not a row, so no table carries a user id.

-- Scrobbler tokens. Only the SHA-256 hash of a token is stored.
CREATE TABLE tokens (
  id TEXT PRIMARY KEY,
  hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);

-- One row per listen. The primary key drops a listen that a client sends
-- twice, so retrying a submission or rerunning an import is safe.
CREATE TABLE listens (
  listened_at INTEGER NOT NULL,
  artist_name TEXT NOT NULL,
  track_name TEXT NOT NULL,
  release_name TEXT,
  recording_msid TEXT NOT NULL,
  recording_mbid TEXT,
  release_mbid TEXT,
  -- JSON array of artist MusicBrainz IDs.
  artist_mbids TEXT NOT NULL DEFAULT '[]',
  -- JSON object: the client's additional_info as it sent it.
  additional_info TEXT NOT NULL DEFAULT '{}',
  inserted_at INTEGER NOT NULL,
  PRIMARY KEY (listened_at, artist_name, track_name)
);

-- The track playing now. The CHECK keeps it to one row.
CREATE TABLE playing_now (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  track_metadata TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
