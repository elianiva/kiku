-- Covers Kiku found by searching music stores for a release's artist and
-- title. A NULL url records a search that found nothing, so the release is
-- not searched again until the retry interval passes. The owner's own
-- covers stay in `covers` and win over these.
CREATE TABLE cover_lookups (
  artist_name TEXT NOT NULL,
  release_name TEXT NOT NULL,
  url TEXT,
  looked_up_at INTEGER NOT NULL,
  PRIMARY KEY (artist_name, release_name)
);
