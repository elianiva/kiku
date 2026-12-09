-- The owner's release for a track, for listens that a scrobbler sent without
-- a release name. Listens match a track by their artist and track text.
CREATE TABLE track_releases (
  artist_name TEXT NOT NULL,
  track_name TEXT NOT NULL,
  release_name TEXT NOT NULL,
  PRIMARY KEY (artist_name, track_name)
);

-- The listens as Kiku's reads see them: a listen without a release name is on
-- the owner's release for its track. The listens keep what the client sent.
CREATE VIEW library_listens AS
SELECT
  listens.listened_at, listens.artist_name, listens.track_name,
  COALESCE(NULLIF(listens.release_name, ''), track_releases.release_name, listens.release_name)
    AS release_name,
  listens.recording_msid, listens.recording_mbid, listens.release_mbid, listens.artist_mbids,
  listens.additional_info, listens.inserted_at
FROM listens
LEFT JOIN track_releases
  ON track_releases.artist_name = listens.artist_name
  AND track_releases.track_name = listens.track_name;
