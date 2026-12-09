-- The owner's release MBID and album page for a release, for releases whose
-- listens carry no MBID or a wrong one. Listens match a release by their
-- artist and release text. The owner's MBID wins over the listens' on reads;
-- the listens keep what the client sent.
CREATE TABLE releases (
  artist_name TEXT NOT NULL,
  release_name TEXT NOT NULL,
  release_mbid TEXT,
  page_url TEXT,
  PRIMARY KEY (artist_name, release_name)
);
