import * as Cloudflare from '@alchemy.run/cloudflare'
import { LibraryStore, type StoredListen } from '@kiku/domain/Library/LibraryStore'
import type { Window } from '@kiku/domain/Library/Range'
import { recordingMsidOf } from '@kiku/domain/Library/Track'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Schema from 'effect/Schema'
import { LibraryDatabase } from './LibraryDatabase.ts'

const Mbids = Schema.fromJsonString(Schema.Array(Schema.String))
const NullableMbids = Schema.NullOr(Mbids)
const Info = Schema.fromJsonString(Schema.JsonObject)
const Nullable = Schema.NullOr(Schema.String)

const ListenRow = Schema.Struct({
  listened_at: Schema.Int,
  inserted_at: Schema.Int,
  artist_name: Schema.NonEmptyString,
  track_name: Schema.NonEmptyString,
  release_name: Nullable,
  recording_msid: Schema.String,
  recording_mbid: Nullable,
  release_mbid: Nullable,
  artist_mbids: Mbids,
  additional_info: Info,
  known_cover: Nullable,
})

const ArtistRow = Schema.Struct({
  artist_name: Schema.String,
  artist_mbids: NullableMbids,
  listen_count: Schema.Int,
})

const ReleaseRow = Schema.Struct({
  ...ArtistRow.fields,
  release_name: Schema.String,
  release_mbid: Nullable,
  known_cover: Nullable,
  page_url: Nullable,
})

const RecordingRow = Schema.Struct({
  ...ArtistRow.fields,
  track_name: Schema.String,
  recording_mbid: Nullable,
  release_name: Nullable,
  release_mbid: Nullable,
  known_cover: Nullable,
})

const ReleaseListensRow = Schema.Struct({
  artist_name: Schema.String,
  release_name: Schema.String,
  listen_count: Schema.Int,
})

const OwnedTrackRow = Schema.Struct({ release_name: Nullable, cover_url: Nullable })

const Total = Schema.Struct({ total: Schema.Int })
const DayRow = Schema.Struct({ day: Schema.Int, listen_count: Schema.Int })
const Summary = Schema.Struct({
  count: Schema.Int,
  latest: Schema.NullOr(Schema.Int),
  oldest: Schema.NullOr(Schema.Int),
})

const toListen = (row: typeof ListenRow.Type): StoredListen => ({
  listenedAt: row.listened_at,
  insertedAt: row.inserted_at,
  recordingMsid: row.recording_msid,
  knownCover: row.known_cover,
  track: {
    artistName: row.artist_name,
    trackName: row.track_name,
    releaseName: row.release_name,
    recordingMbid: row.recording_mbid,
    releaseMbid: row.release_mbid,
    artistMbids: row.artist_mbids,
    additionalInfo: row.additional_info,
  },
})

/** The owner's cover for the release of the row in `table`, else a found one. */
const coverOf = (table: string) => `COALESCE(
  (SELECT url FROM covers
    WHERE covers.artist_name = ${table}.artist_name AND covers.release_name = ${table}.release_name),
  (SELECT url FROM cover_lookups
    WHERE cover_lookups.artist_name = ${table}.artist_name
      AND cover_lookups.release_name = ${table}.release_name)
)`

/** The owner's cover for the track of the row in `table`, else the cover of its release. */
const trackCoverOf = (table: string) => `COALESCE(
  (SELECT url FROM track_covers
    WHERE track_covers.artist_name = ${table}.artist_name
      AND track_covers.track_name = ${table}.track_name),
  ${coverOf(table)}
)`

/** A column of the owner's entry in `releases` for the release of the row in `table`. */
const releaseInfo = (column: 'release_mbid' | 'page_url', table: string) => `(
  SELECT releases.${column} FROM releases
  WHERE releases.artist_name = ${table}.artist_name AND releases.release_name = ${table}.release_name
)`
/** The owner's release MBID wins over `fallback`, the listens' own. */
const mbidOf = (table: string, fallback: string) =>
  `COALESCE(${releaseInfo('release_mbid', table)}, ${fallback})`

/**
 * Reads see each listen with its track's text and IDs, and a listen without
 * a release name on the owner's release for its track.
 */
const LISTENS = 'library_listens AS listens'

const LISTEN_COLUMNS = `
  listened_at, inserted_at, artist_name, track_name, release_name, recording_msid,
  recording_mbid, ${mbidOf('listens', 'listens.release_mbid')} AS release_mbid, artist_mbids,
  additional_info, ${trackCoverOf('listens')} AS known_cover
`
const BETWEEN = 'listened_at BETWEEN ? AND ?'
/** Keeps a known ID over an empty list when only some listens carry one. */
const KNOWN_MBIDS = `MAX(CASE WHEN artist_mbids <> '[]' THEN artist_mbids END)`
const WITHOUT_COVER = `
  SELECT artist_name, release_name, COUNT(*) AS listen_count
  FROM ${LISTENS}
  WHERE release_name IS NOT NULL AND release_name <> ''
  GROUP BY release_name, artist_name
  HAVING ${mbidOf('listens', 'MAX(listens.release_mbid)')} IS NULL AND ${coverOf('listens')} IS NULL
`

/**
 * The `LibraryStore` on a D1 database. A batch of listens becomes two INSERTs,
 * tracks then listens, that read their rows from a JSON parameter, because D1
 * allows only 100 bound parameters per statement. Rows are decoded, so a
 * schema drift fails loudly.
 */
export const libraryOn = (db: Cloudflare.D1.QueryDatabaseClient): LibraryStore['Service'] => {
  const rows =
    <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S) =>
    (query: string, ...binds: Array<unknown>) =>
      db
        .prepare(query)
        .bind(...binds)
        .all()
        .pipe(
          Effect.flatMap(({ results }) => Schema.decodeEffect(Schema.Array(schema))(results)),
          Effect.orDie,
        )
  const run = (query: string, ...binds: Array<unknown>) =>
    db
      .prepare(query)
      .bind(...binds)
      .run()
      .pipe(Effect.asVoid)
  const total = (query: string, ...binds: Array<unknown>) =>
    rows(Total)(query, ...binds).pipe(Effect.map((result) => result[0]?.total ?? 0))
  const window = (w: Window) => [w.from, w.to]

  return {
    addListens: (listens) =>
      listens.length === 0
        ? Effect.void
        : Effect.forEach(listens, ({ listen, insertedAt }) =>
            Effect.map(recordingMsidOf(listen.track), (recordingMsid) => ({
              listened_at: listen.listenedAt,
              artist_name: listen.track.artistName,
              track_name: listen.track.trackName,
              release_name: listen.track.releaseName,
              recording_msid: recordingMsid,
              recording_mbid: listen.track.recordingMbid,
              release_mbid: listen.track.releaseMbid,
              artist_mbids: listen.track.artistMbids,
              additional_info: listen.track.additionalInfo,
              inserted_at: insertedAt,
            })),
          ).pipe(
            // A new track first, then the listens that name it, in one transaction.
            // A known track keeps its text and only fills in the IDs it lacks.
            // `WHERE true` keeps SQLite from reading ON CONFLICT as part of the SELECT.
            Effect.flatMap((encoded) => {
              const json = JSON.stringify(encoded)
              const statement = (query: string) => db.prepare(query).bind(json)
              return db
                .batch([
                  statement(
                    `INSERT INTO tracks (
                      recording_msid, artist_name, track_name, release_name, recording_mbid,
                      release_mbid, artist_mbids
                    )
                    SELECT
                      value ->> 'recording_msid', value ->> 'artist_name', value ->> 'track_name',
                      value ->> 'release_name', value ->> 'recording_mbid',
                      value ->> 'release_mbid', value ->> 'artist_mbids'
                    FROM json_each(?) WHERE true
                    ON CONFLICT (recording_msid) DO UPDATE SET
                      recording_mbid = COALESCE(tracks.recording_mbid, excluded.recording_mbid),
                      release_mbid = COALESCE(tracks.release_mbid, excluded.release_mbid),
                      artist_mbids = CASE WHEN tracks.artist_mbids = '[]'
                        THEN excluded.artist_mbids ELSE tracks.artist_mbids END`,
                  ),
                  statement(
                    `INSERT INTO listens (listened_at, track_id, additional_info, inserted_at)
                    SELECT
                      value ->> 'listened_at', tracks.id, value ->> 'additional_info',
                      value ->> 'inserted_at'
                    FROM json_each(?)
                    JOIN tracks ON tracks.recording_msid = value ->> 'recording_msid'
                    WHERE true
                    ON CONFLICT DO NOTHING`,
                  ),
                ])
                .pipe(Effect.asVoid)
            }),
            Effect.withSpan('LibraryStore.addListens'),
          ),

    setCover: ({ artistName, releaseName, url }) =>
      (url === null
        ? run(
            'DELETE FROM covers WHERE artist_name = ? AND release_name = ?',
            artistName,
            releaseName,
          )
        : run(
            `INSERT INTO covers (artist_name, release_name, url) VALUES (?, ?, ?)
            ON CONFLICT (artist_name, release_name) DO UPDATE SET url = excluded.url`,
            artistName,
            releaseName,
            url,
          )
      ).pipe(Effect.withSpan('LibraryStore.setCover')),

    setRelease: ({ artistName, releaseName, releaseMbid, pageUrl }) =>
      (releaseMbid === null && pageUrl === null
        ? run(
            'DELETE FROM releases WHERE artist_name = ? AND release_name = ?',
            artistName,
            releaseName,
          )
        : run(
            `INSERT INTO releases (artist_name, release_name, release_mbid, page_url)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (artist_name, release_name) DO UPDATE SET
              release_mbid = excluded.release_mbid, page_url = excluded.page_url`,
            artistName,
            releaseName,
            releaseMbid,
            pageUrl,
          )
      ).pipe(Effect.withSpan('LibraryStore.setRelease')),

    setTrackRelease: ({ artistName, trackName, releaseName }) =>
      (releaseName === null
        ? run(
            'DELETE FROM track_releases WHERE artist_name = ? AND track_name = ?',
            artistName,
            trackName,
          )
        : run(
            `INSERT INTO track_releases (artist_name, track_name, release_name) VALUES (?, ?, ?)
            ON CONFLICT (artist_name, track_name) DO UPDATE SET release_name = excluded.release_name`,
            artistName,
            trackName,
            releaseName,
          )
      ).pipe(Effect.withSpan('LibraryStore.setTrackRelease')),

    setTrackCover: ({ artistName, trackName, url }) =>
      (url === null
        ? run(
            'DELETE FROM track_covers WHERE artist_name = ? AND track_name = ?',
            artistName,
            trackName,
          )
        : run(
            `INSERT INTO track_covers (artist_name, track_name, url) VALUES (?, ?, ?)
            ON CONFLICT (artist_name, track_name) DO UPDATE SET url = excluded.url`,
            artistName,
            trackName,
            url,
          )
      ).pipe(Effect.withSpan('LibraryStore.setTrackCover')),

    ownedTrack: ({ artistName, trackName }) =>
      rows(OwnedTrackRow)(
        `SELECT
          (SELECT release_name FROM track_releases WHERE artist_name = ?1 AND track_name = ?2)
            AS release_name,
          (SELECT url FROM track_covers WHERE artist_name = ?1 AND track_name = ?2) AS cover_url`,
        artistName,
        trackName,
      ).pipe(
        Effect.map((result) => ({
          releaseName: result[0]?.release_name ?? null,
          coverUrl: result[0]?.cover_url ?? null,
        })),
        Effect.withSpan('LibraryStore.ownedTrack'),
      ),

    saveLookup: ({ artistName, releaseName, url, at }) =>
      run(
        `INSERT INTO cover_lookups (artist_name, release_name, url, looked_up_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (artist_name, release_name) DO UPDATE SET
          url = excluded.url, looked_up_at = excluded.looked_up_at`,
        artistName,
        releaseName,
        url,
        at,
      ).pipe(Effect.withSpan('LibraryStore.saveLookup')),

    listens: ({ after, before, count }) =>
      (after !== undefined
        ? // The `count` listens just after `after`, still returned newest first.
          rows(ListenRow)(
            `SELECT * FROM (
              SELECT ${LISTEN_COLUMNS} FROM ${LISTENS} WHERE listened_at > ?
              ORDER BY listened_at ASC, artist_name, track_name LIMIT ?
            ) ORDER BY listened_at DESC, artist_name DESC, track_name DESC`,
            after,
            count,
          )
        : rows(ListenRow)(
            `SELECT ${LISTEN_COLUMNS} FROM ${LISTENS} WHERE listened_at < ?
            ORDER BY listened_at DESC, artist_name DESC, track_name DESC LIMIT ?`,
            before ?? Number.MAX_SAFE_INTEGER,
            count,
          )
      ).pipe(
        Effect.map((result) => result.map(toListen)),
        Effect.withSpan('LibraryStore.listens'),
      ),

    summary: rows(Summary)(
      'SELECT COUNT(*) AS count, MAX(listened_at) AS latest, MIN(listened_at) AS oldest FROM listens',
    ).pipe(
      Effect.map((result) => result[0] ?? { count: 0, latest: null, oldest: null }),
      Effect.withSpan('LibraryStore.summary'),
    ),

    topArtists: (w, page) =>
      Effect.all({
        total: total(
          `SELECT COUNT(DISTINCT artist_name) AS total FROM ${LISTENS} WHERE ${BETWEEN}`,
          ...window(w),
        ),
        items: rows(ArtistRow)(
          `SELECT artist_name, ${KNOWN_MBIDS} AS artist_mbids, COUNT(*) AS listen_count
          FROM ${LISTENS} WHERE ${BETWEEN}
          GROUP BY artist_name ORDER BY listen_count DESC, artist_name LIMIT ? OFFSET ?`,
          ...window(w),
          page.count,
          page.offset,
        ),
      }).pipe(
        Effect.map(({ total, items }) => ({
          total,
          items: items.map((row) => ({
            artistName: row.artist_name,
            artistMbids: row.artist_mbids ?? [],
            listenCount: row.listen_count,
          })),
        })),
        Effect.withSpan('LibraryStore.topArtists'),
      ),

    topReleases: (w, page) => {
      const where = `WHERE ${BETWEEN} AND release_name IS NOT NULL AND release_name <> ''`
      return Effect.all({
        total: total(
          `SELECT COUNT(*) AS total FROM (SELECT 1 FROM ${LISTENS} ${where} GROUP BY release_name, artist_name)`,
          ...window(w),
        ),
        items: rows(ReleaseRow)(
          `SELECT release_name, ${mbidOf('listens', 'MAX(listens.release_mbid)')} AS release_mbid,
            artist_name, ${KNOWN_MBIDS} AS artist_mbids, COUNT(*) AS listen_count,
            ${coverOf('listens')} AS known_cover, ${releaseInfo('page_url', 'listens')} AS page_url
          FROM ${LISTENS} ${where}
          GROUP BY release_name, artist_name
          ORDER BY listen_count DESC, release_name, artist_name LIMIT ? OFFSET ?`,
          ...window(w),
          page.count,
          page.offset,
        ),
      }).pipe(
        Effect.map(({ total, items }) => ({
          total,
          items: items.map((row) => ({
            releaseName: row.release_name,
            releaseMbid: row.release_mbid,
            knownCover: row.known_cover,
            pageUrl: row.page_url,
            artistName: row.artist_name,
            artistMbids: row.artist_mbids ?? [],
            listenCount: row.listen_count,
          })),
        })),
        Effect.withSpan('LibraryStore.topReleases'),
      )
    },

    topRecordings: (w, page) => {
      const order = 'ORDER BY listen_count DESC, track_name, artist_name'
      return Effect.all({
        total: total(
          `SELECT COUNT(*) AS total FROM (
            SELECT 1 FROM ${LISTENS} WHERE ${BETWEEN} GROUP BY track_name, artist_name
          )`,
          ...window(w),
        ),
        items: rows(RecordingRow)(
          `SELECT ranked.track_name, ranked.recording_mbid, ranked.release_name,
            ${mbidOf('ranked', 'ranked.release_mbid')} AS release_mbid, ranked.artist_name,
            ranked.artist_mbids, ranked.listen_count, ${trackCoverOf('ranked')} AS known_cover FROM (
            SELECT track_name, MAX(recording_mbid) AS recording_mbid,
              MAX(release_name) AS release_name, MAX(release_mbid) AS release_mbid, artist_name,
              ${KNOWN_MBIDS} AS artist_mbids, COUNT(*) AS listen_count
            FROM ${LISTENS} WHERE ${BETWEEN}
            GROUP BY track_name, artist_name ${order} LIMIT ? OFFSET ?
          ) AS ranked ${order}`,
          ...window(w),
          page.count,
          page.offset,
        ),
      }).pipe(
        Effect.map(({ total, items }) => ({
          total,
          items: items.map((row) => ({
            trackName: row.track_name,
            recordingMbid: row.recording_mbid,
            releaseName: row.release_name,
            releaseMbid: row.release_mbid,
            knownCover: row.known_cover,
            artistName: row.artist_name,
            artistMbids: row.artist_mbids ?? [],
            listenCount: row.listen_count,
          })),
        })),
        Effect.withSpan('LibraryStore.topRecordings'),
      )
    },

    dailyCounts: (w) =>
      rows(DayRow)(
        `SELECT (listened_at / 86400) * 86400 AS day, COUNT(*) AS listen_count
        FROM listens WHERE ${BETWEEN} GROUP BY day ORDER BY day`,
        ...window(w),
      ).pipe(
        Effect.map((result) =>
          result.map((row) => ({ day: row.day, listenCount: row.listen_count })),
        ),
        Effect.withSpan('LibraryStore.dailyCounts'),
      ),

    releasesWithoutCover: (page) =>
      Effect.all({
        total: total(`SELECT COUNT(*) AS total FROM (${WITHOUT_COVER})`),
        items: rows(ReleaseListensRow)(
          `${WITHOUT_COVER} ORDER BY listen_count DESC, release_name, artist_name LIMIT ? OFFSET ?`,
          page.count,
          page.offset,
        ),
      }).pipe(
        Effect.map(({ total, items }) => ({
          total,
          items: items.map((row) => ({
            artistName: row.artist_name,
            releaseName: row.release_name,
            listenCount: row.listen_count,
          })),
        })),
        Effect.withSpan('LibraryStore.releasesWithoutCover'),
      ),

    releasesToLookUp: (limit, retryBefore) =>
      rows(ReleaseListensRow)(
        `SELECT artist_name, release_name, COUNT(*) AS listen_count
        FROM ${LISTENS}
        WHERE release_name IS NOT NULL AND release_name <> ''
        GROUP BY release_name, artist_name
        HAVING ${mbidOf('listens', 'MAX(listens.release_mbid)')} IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM covers
            WHERE covers.artist_name = listens.artist_name
              AND covers.release_name = listens.release_name
          )
          AND NOT EXISTS (
            SELECT 1 FROM cover_lookups
            WHERE cover_lookups.artist_name = listens.artist_name
              AND cover_lookups.release_name = listens.release_name
              AND (cover_lookups.url IS NOT NULL OR cover_lookups.looked_up_at >= ?)
          )
        ORDER BY listen_count DESC, release_name, artist_name
        LIMIT ?`,
        retryBefore,
        limit,
      ).pipe(
        Effect.map((result) =>
          result.map((row) => ({ artistName: row.artist_name, releaseName: row.release_name })),
        ),
        Effect.withSpan('LibraryStore.releasesToLookUp'),
      ),
  }
}

/** The library in the Worker's D1 database. */
export const D1LibraryStore = Layer.effect(
  LibraryStore,
  Effect.map(
    Effect.flatMap(LibraryDatabase, (database) => Cloudflare.D1.QueryDatabase(database)),
    libraryOn,
  ),
)
