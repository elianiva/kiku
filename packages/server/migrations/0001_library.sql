-- The library: what the ListenLog and CoverLog projections write, and what
-- Kiku's queries read. The events in the Kiku model are the record; these
-- tables can be rebuilt from them. Kiku stores one person's listening history,
-- so no table carries a user id.

-- One row per listen. The primary key drops a listen the projection writes
-- again, so a replay changes nothing.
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

-- The owner's own cover for a release, for releases that the Cover Art
-- Archive cannot show. Listens match a cover by their artist and release text.
CREATE TABLE covers (
  artist_name TEXT NOT NULL,
  release_name TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (artist_name, release_name)
);

-- Covers Kiku found by searching music stores. A NULL url records a search
-- that found nothing, so the release is not searched again until the retry
-- interval passes. The owner's covers win over these.
CREATE TABLE cover_lookups (
  artist_name TEXT NOT NULL,
  release_name TEXT NOT NULL,
  url TEXT,
  looked_up_at INTEGER NOT NULL,
  PRIMARY KEY (artist_name, release_name)
);
