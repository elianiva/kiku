import { Effect, Layer, Option, Schema } from 'effect'
import { SqlClient } from 'effect/sql'
import {
  ListenStore,
  type Cover,
  type Listen,
  type Lookup,
  type NewListen,
  type Page,
  type Track,
  type Window,
} from '../contexts/listens/store.ts'
import { sha256Hex } from './digest.ts'

const Mbids = Schema.fromJsonString(Schema.Array(Schema.String))
const NullableMbids = Schema.NullOr(Mbids)
const Info = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
const Nullable = Schema.NullOr(Schema.String)

const ListenRow = Schema.Struct({
  listened_at: Schema.Int,
  inserted_at: Schema.Int,
  artist_name: Schema.String,
  track_name: Schema.String,
  release_name: Nullable,
  recording_msid: Schema.String,
  recording_mbid: Nullable,
  release_mbid: Nullable,
  artist_mbids: Mbids,
  additional_info: Info,
  custom_cover: Nullable,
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
  custom_cover: Nullable,
})

const RecordingRow = Schema.Struct({
  ...ArtistRow.fields,
  track_name: Schema.String,
  recording_mbid: Nullable,
  release_name: Nullable,
  release_mbid: Nullable,
  custom_cover: Nullable,
})

const MissingRow = Schema.Struct({
  artist_name: Schema.String,
  release_name: Schema.String,
  listen_count: Schema.Int,
})

const Total = Schema.Struct({ total: Schema.Int })
const DayRow = Schema.Struct({ day: Schema.Int, listen_count: Schema.Int })
const Summary = Schema.Struct({
  count: Schema.Int,
  latest: Schema.NullOr(Schema.Int),
  oldest: Schema.NullOr(Schema.Int),
})

const TrackJson = Schema.fromJsonString(
  Schema.Struct({
    artistName: Schema.String,
    trackName: Schema.String,
    releaseName: Nullable,
    recordingMbid: Nullable,
    releaseMbid: Nullable,
    artistMbids: Schema.Array(Schema.String),
    additionalInfo: Schema.Record(Schema.String, Schema.Unknown),
  }),
)
const PlayingRow = Schema.Struct({ track_metadata: TrackJson, custom_cover: Nullable })

const rows = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S) =>
  Schema.decodeUnknownEffect(Schema.Array(schema))

const toListen = (row: typeof ListenRow.Type): Listen => ({
  listenedAt: row.listened_at,
  insertedAt: row.inserted_at,
  recordingMsid: row.recording_msid,
  customCover: row.custom_cover,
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

/**
 * The same artist, track, and release text always gets the same ID. The first
 * 16 bytes of a SHA-256 are written in UUID form, as clients expect.
 */
const messyId = (track: Track) =>
  sha256Hex(
    [track.artistName, track.trackName, track.releaseName ?? '']
      .map((part) => part.toLowerCase())
      .join('\u0000'),
  ).pipe(
    Effect.map((hex) =>
      [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20, 32),
      ].join('-'),
    ),
  )

/**
 * `ListenStore` on D1. A submission becomes one INSERT that reads its rows
 * from a JSON parameter, because D1 allows only 100 bound parameters per
 * statement and counts every statement of a batch against the Worker's query
 * limit.
 */
export const D1ListenStore = Layer.effect(
  ListenStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const add = Effect.fn('ListenStore.add')(function* (
      listens: ReadonlyArray<NewListen>,
      insertedAt: number,
    ) {
      if (listens.length === 0) return
      const encoded = yield* Effect.forEach(listens, ({ listenedAt, track }) =>
        Effect.map(messyId(track), (recordingMsid) => ({
          listened_at: listenedAt,
          artist_name: track.artistName,
          track_name: track.trackName,
          release_name: track.releaseName,
          recording_msid: recordingMsid,
          recording_mbid: track.recordingMbid,
          release_mbid: track.releaseMbid,
          artist_mbids: track.artistMbids,
          additional_info: track.additionalInfo,
        })),
      )
      // `WHERE true` keeps SQLite from reading ON CONFLICT as part of the SELECT.
      yield* sql`
        INSERT INTO listens (
          listened_at, artist_name, track_name, release_name, recording_msid,
          recording_mbid, release_mbid, artist_mbids, additional_info, inserted_at
        )
        SELECT
          value ->> 'listened_at', value ->> 'artist_name', value ->> 'track_name',
          value ->> 'release_name', value ->> 'recording_msid', value ->> 'recording_mbid',
          value ->> 'release_mbid', value ->> 'artist_mbids', value ->> 'additional_info',
          ${insertedAt}
        FROM json_each(${JSON.stringify(encoded)})
        WHERE true
        ON CONFLICT DO NOTHING
      `
    }, Effect.orDie)

    /** The owner's cover for the release of the row in `table`, else a found one. */
    const coverOf = (table: string) => sql`COALESCE(
      (
        SELECT url FROM covers
        WHERE covers.artist_name = ${sql(table)}.artist_name
          AND covers.release_name = ${sql(table)}.release_name
      ),
      (
        SELECT url FROM cover_lookups
        WHERE cover_lookups.artist_name = ${sql(table)}.artist_name
          AND cover_lookups.release_name = ${sql(table)}.release_name
      )
    )`

    const columns = sql`
      listened_at, inserted_at, artist_name, track_name, release_name, recording_msid,
      recording_mbid, release_mbid, artist_mbids, additional_info,
      ${coverOf('listens')} AS custom_cover
    `
    const list = Effect.fn('ListenStore.list')(function* (query: {
      readonly after?: number
      readonly before?: number
      readonly count: number
    }) {
      const result =
        query.after !== undefined
          ? // The `count` listens just after `after`, still returned newest first.
            yield* sql`
              SELECT * FROM (
                SELECT ${columns} FROM listens WHERE listened_at > ${query.after}
                ORDER BY listened_at ASC, artist_name, track_name LIMIT ${query.count}
              ) ORDER BY listened_at DESC, artist_name DESC, track_name DESC
            `
          : yield* sql`
              SELECT ${columns} FROM listens
              WHERE listened_at < ${query.before ?? Number.MAX_SAFE_INTEGER}
              ORDER BY listened_at DESC, artist_name DESC, track_name DESC LIMIT ${query.count}
            `
      return (yield* rows(ListenRow)(result)).map(toListen)
    }, Effect.orDie)

    const summary = sql`
      SELECT COUNT(*) AS count, MAX(listened_at) AS latest, MIN(listened_at) AS oldest
      FROM listens
    `.pipe(
      Effect.flatMap(rows(Summary)),
      Effect.map((result) => result[0] ?? { count: 0, latest: null, oldest: null }),
      Effect.orDie,
      Effect.withSpan('ListenStore.summary'),
    )

    const setPlayingNow = Effect.fn('ListenStore.setPlayingNow')(function* (
      track: Track,
      expiresAt: number,
    ) {
      const json = yield* Schema.encodeEffect(TrackJson)(track)
      yield* sql`
        INSERT INTO playing_now (id, track_metadata, expires_at) VALUES (1, ${json}, ${expiresAt})
        ON CONFLICT (id) DO UPDATE SET
          track_metadata = excluded.track_metadata,
          expires_at = excluded.expires_at
      `
    }, Effect.orDie)

    const playingNow = Effect.fn('ListenStore.playingNow')(function* (now: number) {
      const result = yield* sql`
        SELECT track_metadata, ${coverOf('playing')} AS custom_cover
        FROM (
          SELECT track_metadata, track_metadata ->> 'artistName' AS artist_name,
            track_metadata ->> 'releaseName' AS release_name
          FROM playing_now WHERE id = 1 AND expires_at > ${now}
        ) AS playing
      `.pipe(Effect.flatMap(rows(PlayingRow)))
      return Option.map(Option.fromNullishOr(result[0]), (row) => ({
        track: row.track_metadata,
        customCover: row.custom_cover,
      }))
    }, Effect.orDie)

    const between = (window: Window) => sql`listened_at BETWEEN ${window.from} AND ${window.to}`
    // Keeps a known ID over an empty list when only some listens carry one.
    const knownMbids = sql`MAX(CASE WHEN artist_mbids <> '[]' THEN artist_mbids END)`
    const total = (query: Effect.Effect<ReadonlyArray<unknown>, unknown>) =>
      query.pipe(
        Effect.flatMap(rows(Total)),
        Effect.map((result) => result[0]?.total ?? 0),
      )

    const topArtists = Effect.fn('ListenStore.topArtists')(function* (window: Window, page: Page) {
      const items = yield* sql`
        SELECT artist_name, ${knownMbids} AS artist_mbids, COUNT(*) AS listen_count
        FROM listens WHERE ${between(window)}
        GROUP BY artist_name
        ORDER BY listen_count DESC, artist_name
        LIMIT ${page.count} OFFSET ${page.offset}
      `.pipe(Effect.flatMap(rows(ArtistRow)))
      return {
        total: yield* total(
          sql`SELECT COUNT(DISTINCT artist_name) AS total FROM listens WHERE ${between(window)}`,
        ),
        items: items.map((row) => ({
          artistName: row.artist_name,
          artistMbids: row.artist_mbids ?? [],
          listenCount: row.listen_count,
        })),
      }
    }, Effect.orDie)

    const topReleases = Effect.fn('ListenStore.topReleases')(function* (
      window: Window,
      page: Page,
    ) {
      const where = sql`WHERE ${between(window)} AND release_name IS NOT NULL AND release_name <> ''`
      const items = yield* sql`
        SELECT release_name, MAX(release_mbid) AS release_mbid, artist_name,
          ${knownMbids} AS artist_mbids, COUNT(*) AS listen_count,
          ${coverOf('listens')} AS custom_cover
        FROM listens ${where}
        GROUP BY release_name, artist_name
        ORDER BY listen_count DESC, release_name, artist_name
        LIMIT ${page.count} OFFSET ${page.offset}
      `.pipe(Effect.flatMap(rows(ReleaseRow)))
      return {
        total: yield* total(sql`
          SELECT COUNT(*) AS total FROM (
            SELECT 1 FROM listens ${where} GROUP BY release_name, artist_name
          )
        `),
        items: items.map((row) => ({
          releaseName: row.release_name,
          releaseMbid: row.release_mbid,
          customCover: row.custom_cover,
          artistName: row.artist_name,
          artistMbids: row.artist_mbids ?? [],
          listenCount: row.listen_count,
        })),
      }
    }, Effect.orDie)

    const topRecordings = Effect.fn('ListenStore.topRecordings')(function* (
      window: Window,
      page: Page,
    ) {
      const order = sql`ORDER BY listen_count DESC, track_name, artist_name`
      const items = yield* sql`
        SELECT ranked.*, ${coverOf('ranked')} AS custom_cover FROM (
          SELECT track_name, MAX(recording_mbid) AS recording_mbid,
            MAX(release_name) AS release_name, MAX(release_mbid) AS release_mbid, artist_name,
            ${knownMbids} AS artist_mbids, COUNT(*) AS listen_count
          FROM listens WHERE ${between(window)}
          GROUP BY track_name, artist_name
          ${order}
          LIMIT ${page.count} OFFSET ${page.offset}
        ) AS ranked
        ${order}
      `.pipe(Effect.flatMap(rows(RecordingRow)))
      return {
        total: yield* total(sql`
          SELECT COUNT(*) AS total FROM (
            SELECT 1 FROM listens WHERE ${between(window)} GROUP BY track_name, artist_name
          )
        `),
        items: items.map((row) => ({
          trackName: row.track_name,
          recordingMbid: row.recording_mbid,
          releaseName: row.release_name,
          releaseMbid: row.release_mbid,
          customCover: row.custom_cover,
          artistName: row.artist_name,
          artistMbids: row.artist_mbids ?? [],
          listenCount: row.listen_count,
        })),
      }
    }, Effect.orDie)

    const dailyCounts = Effect.fn('ListenStore.dailyCounts')(function* (window: Window) {
      const result = yield* sql`
        SELECT (listened_at / 86400) * 86400 AS day, COUNT(*) AS listen_count
        FROM listens WHERE ${between(window)}
        GROUP BY day ORDER BY day
      `.pipe(Effect.flatMap(rows(DayRow)))
      return result.map((row) => ({ day: row.day, listenCount: row.listen_count }))
    }, Effect.orDie)

    const setCovers = Effect.fn('ListenStore.setCovers')(function* (covers: ReadonlyArray<Cover>) {
      // Only the last update for a release counts.
      const last = new Map(
        covers.map((cover) => [`${cover.artistName}\u0000${cover.releaseName}`, cover]),
      )
      const encoded = JSON.stringify(
        [...last.values()].map((cover) => ({
          artist_name: cover.artistName,
          release_name: cover.releaseName,
          url: cover.url,
        })),
      )
      yield* sql`
        DELETE FROM covers WHERE (artist_name, release_name) IN (
          SELECT value ->> 'artist_name', value ->> 'release_name'
          FROM json_each(${encoded}) WHERE value ->> 'url' IS NULL
        )
      `
      yield* sql`
        INSERT INTO covers (artist_name, release_name, url)
        SELECT value ->> 'artist_name', value ->> 'release_name', value ->> 'url'
        FROM json_each(${encoded}) WHERE value ->> 'url' IS NOT NULL
        ON CONFLICT (artist_name, release_name) DO UPDATE SET url = excluded.url
      `
    }, Effect.orDie)

    const withoutCover = sql`
      SELECT artist_name, release_name, COUNT(*) AS listen_count
      FROM listens
      WHERE release_name IS NOT NULL AND release_name <> ''
      GROUP BY release_name, artist_name
      HAVING MAX(release_mbid) IS NULL AND ${coverOf('listens')} IS NULL
    `
    const releasesWithoutCover = Effect.fn('ListenStore.releasesWithoutCover')(function* (
      page: Page,
    ) {
      const items = yield* sql`
        ${withoutCover}
        ORDER BY listen_count DESC, release_name, artist_name
        LIMIT ${page.count} OFFSET ${page.offset}
      `.pipe(Effect.flatMap(rows(MissingRow)))
      return {
        total: yield* total(sql`SELECT COUNT(*) AS total FROM (${withoutCover})`),
        items: items.map((row) => ({
          artistName: row.artist_name,
          releaseName: row.release_name,
          listenCount: row.listen_count,
        })),
      }
    }, Effect.orDie)

    const releasesToLookUp = Effect.fn('ListenStore.releasesToLookUp')(function* (
      limit: number,
      retryBefore: number,
    ) {
      const result = yield* sql`
        SELECT artist_name, release_name, COUNT(*) AS listen_count
        FROM listens
        WHERE release_name IS NOT NULL AND release_name <> ''
        GROUP BY release_name, artist_name
        HAVING MAX(release_mbid) IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM covers
            WHERE covers.artist_name = listens.artist_name
              AND covers.release_name = listens.release_name
          )
          AND NOT EXISTS (
            SELECT 1 FROM cover_lookups
            WHERE cover_lookups.artist_name = listens.artist_name
              AND cover_lookups.release_name = listens.release_name
              AND (cover_lookups.url IS NOT NULL OR cover_lookups.looked_up_at >= ${retryBefore})
          )
        ORDER BY listen_count DESC, release_name, artist_name
        LIMIT ${limit}
      `.pipe(Effect.flatMap(rows(MissingRow)))
      return result.map((row) => ({ artistName: row.artist_name, releaseName: row.release_name }))
    }, Effect.orDie)

    const saveLookups = Effect.fn('ListenStore.saveLookups')(function* (
      lookups: ReadonlyArray<Lookup>,
      at: number,
    ) {
      if (lookups.length === 0) return
      const encoded = JSON.stringify(
        lookups.map((lookup) => ({
          artist_name: lookup.artistName,
          release_name: lookup.releaseName,
          url: lookup.url,
        })),
      )
      yield* sql`
        INSERT INTO cover_lookups (artist_name, release_name, url, looked_up_at)
        SELECT value ->> 'artist_name', value ->> 'release_name', value ->> 'url', ${at}
        FROM json_each(${encoded}) WHERE true
        ON CONFLICT (artist_name, release_name) DO UPDATE SET
          url = excluded.url,
          looked_up_at = excluded.looked_up_at
      `
    }, Effect.orDie)

    return ListenStore.of({
      releasesToLookUp,
      saveLookups,
      setCovers,
      releasesWithoutCover,
      dailyCounts,
      add,
      list,
      summary,
      setPlayingNow,
      playingNow,
      topArtists,
      topReleases,
      topRecordings,
    })
  }),
)
