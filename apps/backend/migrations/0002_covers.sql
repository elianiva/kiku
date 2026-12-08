-- The owner's own cover for a release, for releases that the Cover Art
-- Archive cannot show. Listens match a cover by their artist and release text.
CREATE TABLE covers (
  artist_name TEXT NOT NULL,
  release_name TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (artist_name, release_name)
);
