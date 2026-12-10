import { scrobbler } from '@kiku/domain/Actor'
import { knownCoverOf } from '@kiku/domain/Cover/KnownCover.view'
import { type ReleaseId, releaseIdOf } from '@kiku/domain/Cover/ReleaseCover.id'
import { CurrentActor } from '@kiku/domain/CurrentActor.context'
import { MAX_LISTENS } from '@kiku/domain/Library/RecordListens.command'
import { dayOf } from '@kiku/domain/Library/ListeningDay.id'
import type { StatsRange } from '@kiku/domain/Library/Range'
import { DEFAULT_COUNT, nowSeconds } from '@kiku/domain/Library/Stats'
import { coverUrl, type Listen, type Track } from '@kiku/domain/Library/Track'
import { releaseNameOf } from '@kiku/domain/Library/KnownTrack.query'
import { type TrackId, trackIdOf } from '@kiku/domain/Library/TrackRelease.id'
import { OwnerProfile } from '@kiku/domain/Owner'
import { OWNER_PLAYER } from '@kiku/domain/Player/Player.id'
import { ScrobblerApi } from '@kiku/domain/ScrobblerApi.api'
import { hashOf } from '@kiku/domain/Token/Token.id'
import { TokenAccess } from '@kiku/domain/Token/TokenAccess.view'
import * as Effect from 'effect/Effect'
import * as HttpApiBuilder from 'effect/http-api/HttpApiBuilder'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Redacted from 'effect/Redacted'
import * as Schema from 'effect/Schema'
import { COVER_LOOKUP_BATCH, lookUpCovers } from '../Cover/CoverLookup.ts'
import { actingAs, anonymous } from '../Sessions.ts'
import * as ListenBrainz from './ListenBrainzApi.ts'

const badRequest = (error: string) => new ListenBrainz.BadRequest({ code: 400, error })
const unauthorized = () =>
  new ListenBrainz.Unauthorized({ code: 401, error: 'Invalid authorization token.' })

/** Reads one optional field of `additional_info`, ignoring a value of the wrong type. */
const field = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  value: unknown,
): S['Type'] | null => Option.getOrNull(Schema.decodeUnknownOption(schema)(value))

const NonEmpty = Schema.NonEmptyString
const Mbids = Schema.Array(Schema.String)
const Positive = Schema.Finite.check(Schema.isGreaterThan(0))
const Info = Schema.JsonObject

const trackFrom = (metadata: ListenBrainz.TrackMetadata): Track => ({
  artistName: metadata.artist_name,
  trackName: metadata.track_name,
  releaseName: field(NonEmpty, metadata.release_name),
  recordingMbid: field(NonEmpty, metadata.additional_info?.['recording_mbid']),
  releaseMbid: field(NonEmpty, metadata.additional_info?.['release_mbid']),
  artistMbids: field(Mbids, metadata.additional_info?.['artist_mbids']) ?? [],
  additionalInfo: field(Info, metadata.additional_info) ?? {},
})

/** Seconds from `duration_ms`, or from `duration`, which some clients send in seconds. */
const durationOf = (track: Track): number | null => {
  const ms = field(Positive, track.additionalInfo['duration_ms'])
  const seconds = ms === null ? field(Positive, track.additionalInfo['duration']) : ms / 1000
  return seconds === null ? null : Math.ceil(seconds)
}

const metadataOf = (track: Track, knownCover: string | null) => ({
  artist_name: track.artistName,
  track_name: track.trackName,
  release_name: track.releaseName,
  additional_info: track.additionalInfo,
  cover_url: coverUrl(knownCover, track.releaseMbid),
})

/** Lets a scrobbler in when its token is one the owner issued and has not revoked. */
const TokenAuth = Layer.effect(
  ListenBrainz.ListenBrainzToken,
  Effect.gen(function* () {
    const access = yield* TokenAccess
    const tokenOf = Effect.fn(function* (header: string) {
      const secret = header.replace(/^Token\s+/i, '').trim()
      if (secret === '') return Option.none()
      const state = yield* access.get(yield* Effect.promise(() => hashOf(secret)))
      return Option.flatMap(state, ({ tokenId, active }) =>
        active && tokenId !== null ? Option.some(tokenId) : Option.none(),
      )
    }, Effect.orDie)
    return ListenBrainz.ListenBrainzToken.of({
      token: Effect.fn(function* (httpEffect, { credential }) {
        const tokenId = yield* tokenOf(Redacted.value(credential))
        if (Option.isNone(tokenId)) return yield* unauthorized()
        return yield* Effect.provideService(httpEffect, CurrentActor, scrobbler(tokenId.value))
      }),
    })
  }),
)

/** The model as the scrobbler the token check let in. */
const asScrobbler = Effect.gen(function* () {
  const actor = yield* CurrentActor
  return yield* ScrobblerApi.clientInProcess.pipe(Effect.provide(actingAs(actor)))
})

/** The model for public reads. */
const asReader = ScrobblerApi.clientInProcess.pipe(Effect.provide(anonymous))

/** Kiku is a client of its own model here: any failure the model reports is a fault. */
const orDie = Effect.orDie

type StatsQuery = Readonly<{ count?: number; offset?: number; range?: StatsRange }>

/**
 * The ListenBrainz endpoints. Each handler calls the Kiku model in process and
 * maps its answer to the ListenBrainz shape; this file only maps the wire.
 * Every user name but the owner's is unknown.
 */
export const ListenBrainzHandlers = HttpApiBuilder.group(
  ListenBrainz.ListenBrainzApi,
  'core',
  Effect.fn(function* (handlers) {
    const { userName } = yield* OwnerProfile
    const access = yield* TokenAccess

    const requireOwner = (name: string) =>
      name.toLowerCase() === userName.toLowerCase()
        ? Effect.void
        : Effect.fail(new ListenBrainz.NotFound({ code: 404, error: `Cannot find user: ${name}` }))

    /** The window and page shared by every stats endpoint. */
    const statsFields = (range: StatsRange, window: { from: number; to: number }, at: number) => ({
      user_id: userName,
      range,
      from_ts: window.from,
      to_ts: window.to,
      last_updated: at,
    })
    const page = (query: StatsQuery) => ({
      range: query.range ?? 'all_time',
      count: query.count ?? DEFAULT_COUNT,
      offset: query.offset ?? 0,
    })

    return handlers.handleAll({
      submitListens: Effect.fn(function* ({ payload: body }) {
        const { listen_type: type, payload } = body
        if (payload.length === 0) {
          return yield* badRequest('JSON document does not contain any listens.')
        }
        if (payload.length > MAX_LISTENS) {
          return yield* badRequest(`Too many listens. Send at most ${MAX_LISTENS}.`)
        }
        if (type !== 'import' && payload.length > 1) {
          return yield* badRequest(
            `JSON document with listen_type ${type} must contain exactly one listen.`,
          )
        }
        const kiku = yield* asScrobbler

        if (type === 'playing_now') {
          // Clients disagree on whether `listened_at` belongs here, so it is ignored.
          const track = trackFrom(payload[0]!.track_metadata)
          yield* kiku
            .ReportPlayingNow({ player: OWNER_PLAYER, track, durationSeconds: durationOf(track) })
            .pipe(orDie)
          return { status: 'ok' as const }
        }

        const listens: Array<Listen> = []
        for (const listen of payload) {
          if (listen.listened_at === undefined) {
            return yield* badRequest('JSON document must contain the key listened_at.')
          }
          listens.push({ listenedAt: listen.listened_at, track: trackFrom(listen.track_metadata) })
        }
        // Each UTC day is one aggregate, so an import spanning days records day by day.
        const days = Map.groupBy(listens, (listen) => dayOf(listen.listenedAt))
        yield* Effect.forEach(days, ([day, onDay]) =>
          kiku.RecordListens({ day, listens: onDay }).pipe(orDie),
        )
        return { status: 'ok' as const }
      }, Effect.scoped),

      // An unknown token is a 200 with `valid: false`. Only a missing token fails.
      validateToken: Effect.fn(function* ({ headers, query }) {
        const token = headers.authorization ?? query.token
        if (token === undefined) {
          return yield* badRequest('You need to provide an Authorization token.')
        }
        const secret = token.replace(/^Token\s+/i, '').trim()
        const state =
          secret === ''
            ? Option.none()
            : yield* access.get(yield* Effect.promise(() => hashOf(secret))).pipe(Effect.orDie)
        const valid = Option.exists(state, ({ active }) => active)
        return valid
          ? { code: 200, message: 'Token valid.', valid, user_name: userName }
          : { code: 200, message: 'Token invalid.', valid }
      }),

      listens: Effect.fn(function* ({ params, query }) {
        yield* requireOwner(params.user_name)
        if (query.min_ts !== undefined && query.max_ts !== undefined) {
          return yield* badRequest('You may only specify max_ts or min_ts, not both.')
        }
        const kiku = yield* asReader
        const { listens } = yield* kiku
          .RecentListens({
            after: query.min_ts ?? null,
            before: query.max_ts ?? null,
            count: query.count ?? DEFAULT_COUNT,
          })
          .pipe(orDie)
        const summary = yield* kiku.ListenTotals({}).pipe(orDie)
        return {
          payload: {
            count: listens.length,
            user_id: userName,
            latest_listen_ts: summary.latest,
            oldest_listen_ts: summary.oldest,
            listens: listens.map((listen) => ({
              listened_at: listen.listenedAt,
              inserted_at: listen.insertedAt,
              user_name: userName,
              recording_msid: listen.recordingMsid,
              track_metadata: metadataOf(listen.track, listen.knownCover),
            })),
          },
        }
      }, Effect.scoped),

      listenCount: Effect.fn(function* ({ params }) {
        yield* requireOwner(params.user_name)
        const kiku = yield* asReader
        return { payload: { count: (yield* kiku.ListenTotals({}).pipe(orDie)).count } }
      }, Effect.scoped),

      playingNow: Effect.fn(function* ({ params }) {
        yield* requireOwner(params.user_name)
        const kiku = yield* asReader
        const state = yield* kiku.NowPlaying.get(OWNER_PLAYER).pipe(orDie)
        const now = yield* nowSeconds
        const track = state?.track != null && state.until > now ? state.track : null
        // The track may not be in the library yet, so its cover comes from the model:
        // the owner's cover for the track, else the covers of its release.
        const known =
          track === null
            ? null
            : yield* kiku
                .KnownTrack({ artistName: track.artistName, trackName: track.trackName })
                .pipe(orDie)
        const releaseName = track === null ? null : releaseNameOf(track, known)
        const cover =
          known?.coverUrl ??
          (track === null || releaseName === null
            ? null
            : knownCoverOf(
                yield* kiku.KnownCover.get(
                  releaseIdOf({ artistName: track.artistName, releaseName }),
                ).pipe(orDie),
              ))
        const playing = track === null ? [] : [track]
        return {
          payload: {
            count: playing.length,
            user_id: userName,
            playing_now: true as const,
            listens: playing.map((playingTrack) => ({
              playing_now: true as const,
              track_metadata: metadataOf(playingTrack, cover),
            })),
          },
        }
      }, Effect.scoped),

      topArtists: Effect.fn(function* ({ params, query }) {
        yield* requireOwner(params.user_name)
        const input = page(query)
        const kiku = yield* asReader
        const { window, computedAt, ranked } = yield* kiku.TopArtists(input).pipe(orDie)
        return {
          payload: {
            ...statsFields(input.range, window, computedAt),
            count: ranked.items.length,
            offset: input.offset,
            total_artist_count: ranked.total,
            artists: ranked.items.map((item) => ({
              artist_name: item.artistName,
              artist_mbids: item.artistMbids,
              listen_count: item.listenCount,
            })),
          },
        }
      }, Effect.scoped),

      topReleases: Effect.fn(function* ({ params, query }) {
        yield* requireOwner(params.user_name)
        const input = page(query)
        const kiku = yield* asReader
        const { window, computedAt, ranked } = yield* kiku.TopReleases(input).pipe(orDie)
        return {
          payload: {
            ...statsFields(input.range, window, computedAt),
            count: ranked.items.length,
            offset: input.offset,
            total_release_count: ranked.total,
            releases: ranked.items.map((item) => ({
              release_name: item.releaseName,
              release_mbid: item.releaseMbid,
              artist_name: item.artistName,
              artist_mbids: item.artistMbids,
              listen_count: item.listenCount,
              cover_url: coverUrl(item.knownCover, item.releaseMbid),
              page_url: item.pageUrl,
            })),
          },
        }
      }, Effect.scoped),

      topRecordings: Effect.fn(function* ({ params, query }) {
        yield* requireOwner(params.user_name)
        const input = page(query)
        const kiku = yield* asReader
        const { window, computedAt, ranked } = yield* kiku.TopRecordings(input).pipe(orDie)
        return {
          payload: {
            ...statsFields(input.range, window, computedAt),
            count: ranked.items.length,
            offset: input.offset,
            total_recording_count: ranked.total,
            recordings: ranked.items.map((item) => ({
              track_name: item.trackName,
              recording_mbid: item.recordingMbid,
              release_name: item.releaseName,
              release_mbid: item.releaseMbid,
              artist_name: item.artistName,
              artist_mbids: item.artistMbids,
              listen_count: item.listenCount,
              cover_url: coverUrl(item.knownCover, item.releaseMbid),
            })),
          },
        }
      }, Effect.scoped),

      listeningActivity: Effect.fn(function* ({ params, query }) {
        yield* requireOwner(params.user_name)
        const range = query.range ?? 'all_time'
        const kiku = yield* asReader
        const { window, computedAt, buckets } = yield* kiku.ListeningActivity({ range }).pipe(orDie)
        return {
          payload: {
            ...statsFields(range, window, computedAt),
            listening_activity: buckets.map((bucket) => ({
              from_ts: bucket.from,
              to_ts: bucket.to,
              time_range: bucket.label,
              listen_count: bucket.listenCount,
            })),
          },
        }
      }, Effect.scoped),
    })
  }),
).pipe(Layer.provide(TokenAuth))

/** Kiku's cover endpoints. The group's middleware already checked the token. */
export const KikuCoversHandlers = HttpApiBuilder.group(
  ListenBrainz.ListenBrainzApi,
  'kiku',
  (handlers) =>
    Effect.succeed(
      handlers.handleAll({
        setCovers: Effect.fn(function* ({ payload }) {
          const kiku = yield* asScrobbler
          // Only the last update for a release counts.
          const last = new Map(
            payload.covers.map((cover) => [
              releaseIdOf({ artistName: cover.artist_name, releaseName: cover.release_name }),
              cover,
            ]),
          )
          yield* Effect.forEach(last, ([release, cover]) =>
            kiku
              .SetCover({
                release,
                artistName: cover.artist_name,
                releaseName: cover.release_name,
                url: cover.cover_url,
              })
              .pipe(orDie),
          )
          return { status: 'ok' as const }
        }, Effect.scoped),
        setReleases: Effect.fn(function* ({ payload }) {
          const kiku = yield* asScrobbler
          // Later updates for a release fill in or replace the fields of earlier ones.
          const merged = new Map<ReleaseId, ListenBrainz.ReleaseUpdate>()
          for (const update of payload.releases) {
            const id = releaseIdOf({
              artistName: update.artist_name,
              releaseName: update.release_name,
            })
            merged.set(id, { ...merged.get(id), ...update })
          }
          yield* Effect.forEach(merged, ([release, update]) => {
            const names = {
              release,
              artistName: update.artist_name,
              releaseName: update.release_name,
            }
            const info = {
              ...(update.release_mbid === undefined ? {} : { releaseMbid: update.release_mbid }),
              ...(update.page_url === undefined ? {} : { pageUrl: update.page_url }),
            }
            return Effect.all([
              Object.keys(info).length === 0
                ? Effect.void
                : kiku.SetRelease({ ...names, ...info }).pipe(orDie),
              update.cover_url === undefined
                ? Effect.void
                : kiku.SetCover({ ...names, url: update.cover_url }).pipe(orDie),
            ])
          })
          return { status: 'ok' as const }
        }, Effect.scoped),
        setTracks: Effect.fn(function* ({ payload }) {
          const kiku = yield* asScrobbler
          // Later updates for a track fill in or replace the fields of earlier ones.
          const merged = new Map<TrackId, ListenBrainz.TrackUpdate>()
          for (const update of payload.tracks) {
            const id = trackIdOf({ artistName: update.artist_name, trackName: update.track_name })
            merged.set(id, { ...merged.get(id), ...update })
          }
          // Each track is its own aggregate, so the commands run side by side.
          yield* Effect.forEach(
            merged,
            ([track, update]) => {
              const names = { track, artistName: update.artist_name, trackName: update.track_name }
              return Effect.all([
                update.release_name === undefined
                  ? Effect.void
                  : kiku
                      .SetTrackRelease({ ...names, releaseName: update.release_name })
                      .pipe(orDie),
                update.cover_url === undefined
                  ? Effect.void
                  : kiku.SetTrackCover({ ...names, url: update.cover_url }).pipe(orDie),
              ])
            },
            { concurrency: 16 },
          )
          return { status: 'ok' as const }
        }, Effect.scoped),
        missingCovers: Effect.fn(function* ({ query }) {
          const count = query.count ?? DEFAULT_COUNT
          const offset = query.offset ?? 0
          const kiku = yield* asScrobbler
          const ranked = yield* kiku.MissingCovers({ count, offset }).pipe(orDie)
          return {
            payload: {
              count: ranked.items.length,
              offset,
              total: ranked.total,
              releases: ranked.items.map((item) => ({
                artist_name: item.artistName,
                release_name: item.releaseName,
                listen_count: item.listenCount,
              })),
            },
          }
        }, Effect.scoped),
        lookUpCovers: ({ query }) =>
          lookUpCovers(query.count ?? COVER_LOOKUP_BATCH).pipe(
            Effect.map(({ lookedUp, found }) => ({ looked_up: lookedUp, found })),
          ),
      }),
    ),
).pipe(Layer.provide(TokenAuth))

/** The routes, served under `LISTENBRAINZ_PATH`. */
export const ListenBrainzRoutes = HttpApiBuilder.layer(ListenBrainz.ListenBrainzApi).pipe(
  Layer.provide(Layer.mergeAll(ListenBrainzHandlers, KikuCoversHandlers)),
)
