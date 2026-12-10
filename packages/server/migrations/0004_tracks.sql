-- One row per track, keyed like ListenBrainz's MessyBrainz ID: the same
-- artist, track, and release text, in any case, is the same track. A listen
-- names its track by id instead of repeating the text. The first text seen
-- for a track is the one Kiku shows, and a later listen only fills in the
-- MusicBrainz IDs the track lacks.
CREATE TABLE tracks (
  id INTEGER PRIMARY KEY,
  recording_msid TEXT NOT NULL UNIQUE,
  artist_name TEXT NOT NULL,
  track_name TEXT NOT NULL,
  release_name TEXT,
  recording_mbid TEXT,
  release_mbid TEXT,
  -- JSON array of artist MusicBrainz IDs.
  artist_mbids TEXT NOT NULL DEFAULT '[]'
);

-- The same upsert the store runs for each new listen, in the order the
-- listens arrived. `WHERE true` keeps SQLite from reading ON CONFLICT as part
-- of the SELECT.
INSERT INTO tracks (
  recording_msid, artist_name, track_name, release_name, recording_mbid, release_mbid, artist_mbids
)
SELECT
  recording_msid, artist_name, track_name, release_name, recording_mbid, release_mbid, artist_mbids
FROM listens WHERE true
ORDER BY inserted_at, listened_at, artist_name, track_name
ON CONFLICT (recording_msid) DO UPDATE SET
  recording_mbid = COALESCE(tracks.recording_mbid, excluded.recording_mbid),
  release_mbid = COALESCE(tracks.release_mbid, excluded.release_mbid),
  artist_mbids = CASE WHEN tracks.artist_mbids = '[]' THEN excluded.artist_mbids
    ELSE tracks.artist_mbids END;

-- One row per listen. The primary key drops a listen the projection writes
-- again, so a replay changes nothing.
CREATE TABLE track_listens (
  listened_at INTEGER NOT NULL,
  track_id INTEGER NOT NULL REFERENCES tracks (id),
  -- JSON object: the client's additional_info as it sent it.
  additional_info TEXT NOT NULL DEFAULT '{}',
  inserted_at INTEGER NOT NULL,
  PRIMARY KEY (listened_at, track_id)
);

INSERT OR IGNORE INTO track_listens (listened_at, track_id, additional_info, inserted_at)
SELECT listens.listened_at, tracks.id, listens.additional_info, listens.inserted_at
FROM listens JOIN tracks ON tracks.recording_msid = listens.recording_msid;

DROP VIEW library_listens;
DROP TABLE listens;
ALTER TABLE track_listens RENAME TO listens;

-- The owner's own cover for a track, as a direct image URL. It wins over the
-- covers of the track's release and over the Cover Art Archive.
CREATE TABLE track_covers (
  artist_name TEXT NOT NULL,
  track_name TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (artist_name, track_name)
);

-- The listens as Kiku's reads see them: with their track's text and IDs, and
-- a listen of a track without a release name on the owner's release for it.
CREATE VIEW library_listens AS
SELECT
  listens.listened_at, tracks.artist_name, tracks.track_name,
  COALESCE(NULLIF(tracks.release_name, ''), track_releases.release_name, tracks.release_name)
    AS release_name,
  tracks.recording_msid, tracks.recording_mbid, tracks.release_mbid, tracks.artist_mbids,
  listens.additional_info, listens.inserted_at
FROM listens
JOIN tracks ON tracks.id = listens.track_id
LEFT JOIN track_releases
  ON track_releases.artist_name = tracks.artist_name
  AND track_releases.track_name = tracks.track_name;
