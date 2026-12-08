import { Clock, Context, Effect, Layer, Option, Schema } from 'effect'
import { ListenBrainz } from '@kiku/rpc'
import { Owner } from '../owner/owner.ts'
import { bucketsFor, windowFor } from './ranges.ts'
import { ListenStore, type Listen, type Track } from './store.ts'

/** ListenBrainz's limits and defaults, so clients see the same behavior. */
const MAX_LISTENS_PER_REQUEST = 1000
const DEFAULT_ITEMS_PER_GET = 25
/** How long a playing-now track shows when the client sends no duration. */
const PLAYING_NOW_SECONDS = 10 * 60

const badRequest = (error: string) => new ListenBrainz.BadRequest({ code: 400, error })

/** Reads one optional field of `additional_info`, ignoring a value of the wrong type. */
const field = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  value: unknown,
): S['Type'] | null => Option.getOrNull(Schema.decodeUnknownOption(schema)(value))

const NonEmpty = Schema.NonEmptyString
const Mbids = Schema.Array(Schema.String)
const Positive = Schema.Finite.check(Schema.isGreaterThan(0))

const trackFrom = (metadata: ListenBrainz.TrackMetadata): Track => {
  const info = metadata.additional_info ?? {}
  return {
    artistName: metadata.artist_name,
    trackName: metadata.track_name,
    releaseName: field(NonEmpty, metadata.release_name),
    recordingMbid: field(NonEmpty, info['recording_mbid']),
    releaseMbid: field(NonEmpty, info['release_mbid']),
    artistMbids: field(Mbids, info['artist_mbids']) ?? [],
    additionalInfo: info,
  }
}

/** Seconds from `duration_ms`, or from `duration`, which some clients send in seconds. */
const durationOf = (track: Track): number | null => {
  const ms = field(Positive, track.additionalInfo['duration_ms'])
  return ms === null ? field(Positive, track.additionalInfo['duration']) : Math.ceil(ms / 1000)
}

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The owner's own cover wins. Otherwise a release MBID gives the Cover Art
 * Archive's 250 px front image, which redirects to the file or answers 404.
 */
export const coverUrl = (customCover: string | null, releaseMbid: string | null) =>
  customCover ??
  (releaseMbid !== null && MBID.test(releaseMbid)
    ? `https://coverartarchive.org/release/${releaseMbid.toLowerCase()}/front-250`
    : null)

const metadataOf = (track: Track, customCover: string | null) => ({
  artist_name: track.artistName,
  track_name: track.trackName,
  release_name: track.releaseName,
  additional_info: track.additionalInfo,
  cover_url: coverUrl(customCover, track.releaseMbid),
})

const nowSeconds = Effect.map(Clock.currentTimeMillis, (ms) => Math.floor(ms / 1000))

type StatsQuery = Readonly<{
  count?: number
  offset?: number
  range?: ListenBrainz.StatsRange
}>

/**
 * The ListenBrainz behavior Kiku serves: accept submissions, and answer the
 * listen and stats queries for the owner. Every user name but the owner's is
 * unknown.
 */
export class Library extends Context.Service<
  Library,
  Readonly<{
    submitListens: (
      body: ListenBrainz.SubmitListens,
    ) => Effect.Effect<{ readonly status: 'ok' }, ListenBrainz.BadRequest>
    listens: (
      userName: string,
      query: Readonly<{ min_ts?: number; max_ts?: number; count?: number }>,
    ) => Effect.Effect<ListenBrainz.Listens, ListenBrainz.BadRequest | ListenBrainz.NotFound>
    listenCount: (
      userName: string,
    ) => Effect.Effect<typeof ListenBrainz.ListenCount.Type, ListenBrainz.NotFound>
    playingNow: (userName: string) => Effect.Effect<ListenBrainz.PlayingNow, ListenBrainz.NotFound>
    topArtists: (
      userName: string,
      query: StatsQuery,
    ) => Effect.Effect<typeof ListenBrainz.ArtistStats.Type, ListenBrainz.NotFound>
    topReleases: (
      userName: string,
      query: StatsQuery,
    ) => Effect.Effect<typeof ListenBrainz.ReleaseStats.Type, ListenBrainz.NotFound>
    topRecordings: (
      userName: string,
      query: StatsQuery,
    ) => Effect.Effect<typeof ListenBrainz.RecordingStats.Type, ListenBrainz.NotFound>
    listeningActivity: (
      userName: string,
      query: Readonly<{ range?: ListenBrainz.StatsRange }>,
    ) => Effect.Effect<ListenBrainz.ListeningActivity, ListenBrainz.NotFound>
    setCovers: (
      covers: ReadonlyArray<ListenBrainz.CoverUpdate>,
    ) => Effect.Effect<{ readonly status: 'ok' }>
    missingCovers: (
      query: Readonly<{ count?: number; offset?: number }>,
    ) => Effect.Effect<ListenBrainz.MissingCovers>
  }>
>()('kiku/backend/Library') {
  static readonly layer = Layer.effect(
    Library,
    Effect.gen(function* () {
      const store = yield* ListenStore
      const owner = yield* Owner

      const requireOwner = (userName: string) =>
        userName.toLowerCase() === owner.userName.toLowerCase()
          ? Effect.void
          : Effect.fail(
              new ListenBrainz.NotFound({ code: 404, error: `Cannot find user: ${userName}` }),
            )

      const submitListens = Effect.fn('Library.submitListens')(function* (
        body: ListenBrainz.SubmitListens,
      ) {
        const { listen_type: type, payload } = body
        if (payload.length === 0)
          return yield* badRequest('JSON document does not contain any listens.')
        if (payload.length > MAX_LISTENS_PER_REQUEST) {
          return yield* badRequest(`Too many listens. Send at most ${MAX_LISTENS_PER_REQUEST}.`)
        }
        if (type !== 'import' && payload.length > 1) {
          return yield* badRequest(
            `JSON document with listen_type ${type} must contain exactly one listen.`,
          )
        }
        const now = yield* nowSeconds

        if (type === 'playing_now') {
          // Clients disagree on whether `listened_at` belongs here, so it is ignored.
          const track = trackFrom(payload[0]!.track_metadata)
          yield* store.setPlayingNow(track, now + (durationOf(track) ?? PLAYING_NOW_SECONDS))
          return { status: 'ok' as const }
        }

        const listens = []
        for (const listen of payload) {
          if (listen.listened_at === undefined) {
            return yield* badRequest('JSON document must contain the key listened_at.')
          }
          listens.push({ listenedAt: listen.listened_at, track: trackFrom(listen.track_metadata) })
        }
        yield* store.add(listens, now)
        return { status: 'ok' as const }
      })

      const toWire = (listen: Listen): ListenBrainz.Listen => ({
        listened_at: listen.listenedAt,
        inserted_at: listen.insertedAt,
        user_name: owner.userName,
        recording_msid: listen.recordingMsid,
        track_metadata: metadataOf(listen.track, listen.customCover),
      })

      const listens = Effect.fn('Library.listens')(function* (
        userName: string,
        query: Readonly<{ min_ts?: number; max_ts?: number; count?: number }>,
      ) {
        yield* requireOwner(userName)
        if (query.min_ts !== undefined && query.max_ts !== undefined) {
          return yield* badRequest('You may only specify max_ts or min_ts, not both.')
        }
        const count = query.count ?? DEFAULT_ITEMS_PER_GET
        const found = yield* store.list(
          query.min_ts !== undefined
            ? { after: query.min_ts, count }
            : query.max_ts !== undefined
              ? { before: query.max_ts, count }
              : { count },
        )
        const summary = yield* store.summary
        return {
          payload: {
            count: found.length,
            user_id: owner.userName,
            latest_listen_ts: summary.latest,
            oldest_listen_ts: summary.oldest,
            listens: found.map(toWire),
          },
        }
      })

      const listenCount = Effect.fn('Library.listenCount')(function* (userName: string) {
        yield* requireOwner(userName)
        return { payload: { count: (yield* store.summary).count } }
      })

      const playingNow = Effect.fn('Library.playingNow')(function* (userName: string) {
        yield* requireOwner(userName)
        const playing = yield* store.playingNow(yield* nowSeconds)
        const listens = Option.match(playing, {
          onNone: () => [],
          onSome: ({ track, customCover }) => [
            { playing_now: true as const, track_metadata: metadataOf(track, customCover) },
          ],
        })
        return {
          payload: {
            count: listens.length,
            user_id: owner.userName,
            playing_now: true as const,
            listens,
          },
        }
      })

      /** Resolves the window and page shared by every stats endpoint. */
      const statsRequest = Effect.fnUntraced(function* (userName: string, query: StatsQuery) {
        yield* requireOwner(userName)
        const now = yield* nowSeconds
        const range = query.range ?? 'all_time'
        const window = windowFor(range, now)
        const page = { count: query.count ?? DEFAULT_ITEMS_PER_GET, offset: query.offset ?? 0 }
        return {
          window,
          page,
          fields: {
            user_id: owner.userName,
            range,
            offset: page.offset,
            from_ts: window.from,
            to_ts: window.to,
            last_updated: now,
          },
        }
      })

      const topArtists = Effect.fn('Library.topArtists')(function* (
        userName: string,
        query: StatsQuery,
      ) {
        const { window, page, fields } = yield* statsRequest(userName, query)
        const ranked = yield* store.topArtists(window, page)
        return {
          payload: {
            ...fields,
            count: ranked.items.length,
            total_artist_count: ranked.total,
            artists: ranked.items.map((item) => ({
              artist_name: item.artistName,
              artist_mbids: item.artistMbids,
              listen_count: item.listenCount,
            })),
          },
        }
      })

      const topReleases = Effect.fn('Library.topReleases')(function* (
        userName: string,
        query: StatsQuery,
      ) {
        const { window, page, fields } = yield* statsRequest(userName, query)
        const ranked = yield* store.topReleases(window, page)
        return {
          payload: {
            ...fields,
            count: ranked.items.length,
            total_release_count: ranked.total,
            releases: ranked.items.map((item) => ({
              release_name: item.releaseName,
              release_mbid: item.releaseMbid,
              artist_name: item.artistName,
              artist_mbids: item.artistMbids,
              listen_count: item.listenCount,
              cover_url: coverUrl(item.customCover, item.releaseMbid),
            })),
          },
        }
      })

      const topRecordings = Effect.fn('Library.topRecordings')(function* (
        userName: string,
        query: StatsQuery,
      ) {
        const { window, page, fields } = yield* statsRequest(userName, query)
        const ranked = yield* store.topRecordings(window, page)
        return {
          payload: {
            ...fields,
            count: ranked.items.length,
            total_recording_count: ranked.total,
            recordings: ranked.items.map((item) => ({
              track_name: item.trackName,
              recording_mbid: item.recordingMbid,
              release_name: item.releaseName,
              release_mbid: item.releaseMbid,
              artist_name: item.artistName,
              artist_mbids: item.artistMbids,
              listen_count: item.listenCount,
              cover_url: coverUrl(item.customCover, item.releaseMbid),
            })),
          },
        }
      })

      const listeningActivity = Effect.fn('Library.listeningActivity')(function* (
        userName: string,
        query: Readonly<{ range?: ListenBrainz.StatsRange }>,
      ) {
        yield* requireOwner(userName)
        const now = yield* nowSeconds
        const range = query.range ?? 'all_time'
        const window = windowFor(range, now)
        const days = yield* store.dailyCounts(window)
        const buckets = bucketsFor(range, window, (yield* store.summary).oldest)
        return {
          payload: {
            user_id: owner.userName,
            range,
            from_ts: window.from,
            to_ts: window.to,
            last_updated: now,
            listening_activity: buckets.map((bucket) => ({
              from_ts: bucket.from,
              to_ts: bucket.to,
              time_range: bucket.label,
              listen_count: days
                .filter((day) => day.day >= bucket.from && day.day <= bucket.to)
                .reduce((sum, day) => sum + day.listenCount, 0),
            })),
          },
        }
      })

      const setCovers = Effect.fn('Library.setCovers')(function* (
        covers: ReadonlyArray<ListenBrainz.CoverUpdate>,
      ) {
        yield* store.setCovers(
          covers.map((cover) => ({
            artistName: cover.artist_name,
            releaseName: cover.release_name,
            url: cover.cover_url,
          })),
        )
        return { status: 'ok' as const }
      })

      const missingCovers = Effect.fn('Library.missingCovers')(function* (
        query: Readonly<{ count?: number; offset?: number }>,
      ) {
        const page = { count: query.count ?? DEFAULT_ITEMS_PER_GET, offset: query.offset ?? 0 }
        const ranked = yield* store.releasesWithoutCover(page)
        return {
          payload: {
            count: ranked.items.length,
            offset: page.offset,
            total: ranked.total,
            releases: ranked.items.map((item) => ({
              artist_name: item.artistName,
              release_name: item.releaseName,
              listen_count: item.listenCount,
            })),
          },
        }
      })

      return Library.of({
        setCovers,
        missingCovers,
        listeningActivity,
        submitListens,
        listens,
        listenCount,
        playingNow,
        topArtists,
        topReleases,
        topRecordings,
      })
    }),
  )
}
