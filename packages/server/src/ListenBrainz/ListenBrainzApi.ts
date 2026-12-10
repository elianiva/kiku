import { AbsoluteUrl, ReleaseMbid } from '@kiku/domain/Cover/ReleaseCover.id'
import { CurrentActor } from '@kiku/domain/CurrentActor.context'
import { StatsRange } from '@kiku/domain/Library/Range'
import { LISTENBRAINZ_PATH } from '@kiku/domain/Paths'
import * as HttpApi from 'effect/http-api/HttpApi'
import * as HttpApiEndpoint from 'effect/http-api/HttpApiEndpoint'
import * as HttpApiGroup from 'effect/http-api/HttpApiGroup'
import * as HttpApiMiddleware from 'effect/http-api/HttpApiMiddleware'
import * as HttpApiSecurity from 'effect/http-api/HttpApiSecurity'
import * as Schema from 'effect/Schema'

/**
 * The subset of the ListenBrainz API that Kiku serves. Paths, field names, and
 * response envelopes follow https://listenbrainz.readthedocs.io so existing
 * scrobblers work after changing only the base URL. Handlers call the Kiku
 * model in process and map its answers to these shapes, so only what is
 * declared here leaves the Worker.
 */

/** The `{ code, error }` body ListenBrainz sends with every failure. */
export class BadRequest extends Schema.Error<BadRequest, { readonly brand: unique symbol }>(
  'Kiku/ListenBrainz/BadRequest',
)({ code: Schema.Literal(400), error: Schema.String }, { httpApiStatus: 400 }) {}

export class Unauthorized extends Schema.Error<Unauthorized, { readonly brand: unique symbol }>(
  'Kiku/ListenBrainz/Unauthorized',
)({ code: Schema.Literal(401), error: Schema.String }, { httpApiStatus: 401 }) {}

export class NotFound extends Schema.Error<NotFound, { readonly brand: unique symbol }>(
  'Kiku/ListenBrainz/NotFound',
)({ code: Schema.Literal(404), error: Schema.String }, { httpApiStatus: 404 }) {}

/** Free-form metadata: MusicBrainz IDs, duration, the submitting client, and anything else. */
export const AdditionalInfo = Schema.Record(Schema.String, Schema.Unknown)

export const TrackMetadata = Schema.Struct({
  artist_name: Schema.NonEmptyString,
  track_name: Schema.NonEmptyString,
  release_name: Schema.optionalKey(Schema.NullOr(Schema.String)),
  additional_info: Schema.optionalKey(Schema.NullOr(AdditionalInfo)),
})
export type TrackMetadata = typeof TrackMetadata.Type

export const ListenType = Schema.Literals(['single', 'import', 'playing_now'])
export type ListenType = typeof ListenType.Type

export const SubmittedListen = Schema.Struct({
  listened_at: Schema.optionalKey(Schema.Int),
  track_metadata: TrackMetadata,
})

export const SubmitListens = Schema.Struct({
  listen_type: ListenType,
  payload: Schema.Array(SubmittedListen),
})
export type SubmitListens = typeof SubmitListens.Type

export const TokenValidation = Schema.Struct({
  code: Schema.Int,
  message: Schema.String,
  valid: Schema.Boolean,
  user_name: Schema.optionalKey(Schema.String),
})

/**
 * A Kiku extension to ListenBrainz responses: the owner's own cover for the
 * release, else the Cover Art Archive front image for its release MBID.
 */
const coverUrl = Schema.NullOr(Schema.String)

export const StoredTrackMetadata = Schema.Struct({
  artist_name: Schema.String,
  track_name: Schema.String,
  release_name: Schema.NullOr(Schema.String),
  additional_info: AdditionalInfo,
  cover_url: coverUrl,
})

export const Listen = Schema.Struct({
  listened_at: Schema.Int,
  inserted_at: Schema.Int,
  user_name: Schema.String,
  recording_msid: Schema.String,
  track_metadata: StoredTrackMetadata,
})
export type Listen = typeof Listen.Type

export const Listens = Schema.Struct({
  payload: Schema.Struct({
    count: Schema.Int,
    user_id: Schema.String,
    latest_listen_ts: Schema.NullOr(Schema.Int),
    oldest_listen_ts: Schema.NullOr(Schema.Int),
    listens: Schema.Array(Listen),
  }),
})
export type Listens = typeof Listens.Type

export const PlayingNow = Schema.Struct({
  payload: Schema.Struct({
    count: Schema.Int,
    user_id: Schema.String,
    playing_now: Schema.Literal(true),
    listens: Schema.Array(
      Schema.Struct({ playing_now: Schema.Literal(true), track_metadata: StoredTrackMetadata }),
    ),
  }),
})
export type PlayingNow = typeof PlayingNow.Type

export const ListenCount = Schema.Struct({ payload: Schema.Struct({ count: Schema.Int }) })

export const StatsQuery = {
  count: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  range: Schema.optionalKey(StatsRange),
}

/** Fields every stats payload shares. `last_updated` is now: Kiku computes stats per request. */
const statsFields = {
  user_id: Schema.String,
  range: StatsRange,
  count: Schema.Int,
  offset: Schema.Int,
  from_ts: Schema.Int,
  to_ts: Schema.Int,
  last_updated: Schema.Int,
}

export const ArtistStat = Schema.Struct({
  artist_name: Schema.String,
  artist_mbids: Schema.Array(Schema.String),
  listen_count: Schema.Int,
})

export const ReleaseStat = Schema.Struct({
  release_name: Schema.String,
  release_mbid: Schema.NullOr(Schema.String),
  artist_name: Schema.String,
  artist_mbids: Schema.Array(Schema.String),
  listen_count: Schema.Int,
  cover_url: coverUrl,
  /** A Kiku extension: the owner's album page for the release. */
  page_url: Schema.NullOr(Schema.String),
})

export const RecordingStat = Schema.Struct({
  track_name: Schema.String,
  recording_mbid: Schema.NullOr(Schema.String),
  release_name: Schema.NullOr(Schema.String),
  release_mbid: Schema.NullOr(Schema.String),
  artist_name: Schema.String,
  artist_mbids: Schema.Array(Schema.String),
  listen_count: Schema.Int,
  cover_url: coverUrl,
})

export const ArtistStats = Schema.Struct({
  payload: Schema.Struct({
    ...statsFields,
    artists: Schema.Array(ArtistStat),
    total_artist_count: Schema.Int,
  }),
})

export const ReleaseStats = Schema.Struct({
  payload: Schema.Struct({
    ...statsFields,
    releases: Schema.Array(ReleaseStat),
    total_release_count: Schema.Int,
  }),
})

export const RecordingStats = Schema.Struct({
  payload: Schema.Struct({
    ...statsFields,
    recordings: Schema.Array(RecordingStat),
    total_recording_count: Schema.Int,
  }),
})

/** Listens per time bucket. Buckets are days, weeks, months, or years, depending on the range. */
export const ListeningActivity = Schema.Struct({
  payload: Schema.Struct({
    user_id: Schema.String,
    range: StatsRange,
    from_ts: Schema.Int,
    to_ts: Schema.Int,
    last_updated: Schema.Int,
    listening_activity: Schema.Array(
      Schema.Struct({
        from_ts: Schema.Int,
        to_ts: Schema.Int,
        time_range: Schema.String,
        listen_count: Schema.Int,
      }),
    ),
  }),
})
export type ListeningActivity = typeof ListeningActivity.Type

/**
 * Scrobblers send `Authorization: Token <token>`. The middleware owns the
 * prefix, so the endpoint never sees the raw header, and provides the
 * scrobbler the token belongs to as the actor.
 */
export class ListenBrainzToken extends HttpApiMiddleware.Service<
  ListenBrainzToken,
  { provides: CurrentActor }
>()('Kiku/ListenBrainz/ListenBrainzToken', {
  requiredForClient: true,
  security: { token: HttpApiSecurity.apiKey({ key: 'Authorization', in: 'header' }) },
  error: Unauthorized,
}) {}

const userParams = { user_name: Schema.String }

export class ListenBrainzCore extends HttpApiGroup.make('core', { topLevel: true })
  .add(
    HttpApiEndpoint.post('submitListens', '/submit-listens', {
      payload: SubmitListens,
      success: Schema.Struct({ status: Schema.Literal('ok') }),
      error: BadRequest,
    }).middleware(ListenBrainzToken),
    // An unknown token is a 200 with `valid: false`. Only a missing token fails.
    HttpApiEndpoint.get('validateToken', '/validate-token', {
      headers: { authorization: Schema.optionalKey(Schema.String) },
      query: { token: Schema.optionalKey(Schema.String) },
      success: TokenValidation,
      error: BadRequest,
    }),
    HttpApiEndpoint.get('listens', '/user/:user_name/listens', {
      params: userParams,
      query: {
        min_ts: Schema.optionalKey(Schema.Int),
        max_ts: Schema.optionalKey(Schema.Int),
        count: Schema.optionalKey(
          Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
        ),
      },
      success: Listens,
      error: [BadRequest, NotFound],
    }),
    HttpApiEndpoint.get('listenCount', '/user/:user_name/listen-count', {
      params: userParams,
      success: ListenCount,
      error: NotFound,
    }),
    HttpApiEndpoint.get('playingNow', '/user/:user_name/playing-now', {
      params: userParams,
      success: PlayingNow,
      error: NotFound,
    }),
    HttpApiEndpoint.get('topArtists', '/stats/user/:user_name/artists', {
      params: userParams,
      query: StatsQuery,
      success: ArtistStats,
      error: NotFound,
    }),
    HttpApiEndpoint.get('topReleases', '/stats/user/:user_name/releases', {
      params: userParams,
      query: StatsQuery,
      success: ReleaseStats,
      error: NotFound,
    }),
    HttpApiEndpoint.get('topRecordings', '/stats/user/:user_name/recordings', {
      params: userParams,
      query: StatsQuery,
      success: RecordingStats,
      error: NotFound,
    }),
    HttpApiEndpoint.get('listeningActivity', '/stats/user/:user_name/listening-activity', {
      params: userParams,
      query: { range: Schema.optionalKey(StatsRange) },
      success: ListeningActivity,
      error: NotFound,
    }),
  )
  .prefix(LISTENBRAINZ_PATH) {}

/** Sets the owner's cover for one release. `null` removes it. */
export const CoverUpdate = Schema.Struct({
  artist_name: Schema.NonEmptyString,
  release_name: Schema.NonEmptyString,
  cover_url: Schema.NullOr(AbsoluteUrl),
})
export type CoverUpdate = typeof CoverUpdate.Type

export const CoverUpdates = Schema.Struct({
  covers: Schema.Array(CoverUpdate).check(Schema.isMaxLength(1000)),
})

/** A field that is left out keeps its value; `null` clears it. */
export const ReleaseUpdate = Schema.Struct({
  artist_name: Schema.NonEmptyString,
  release_name: Schema.NonEmptyString,
  release_mbid: Schema.optionalKey(Schema.NullOr(ReleaseMbid)),
  page_url: Schema.optionalKey(Schema.NullOr(AbsoluteUrl)),
  cover_url: Schema.optionalKey(Schema.NullOr(AbsoluteUrl)),
})
export type ReleaseUpdate = typeof ReleaseUpdate.Type

export const ReleaseUpdates = Schema.Struct({
  releases: Schema.Array(ReleaseUpdate).check(Schema.isMaxLength(1000)),
})

/**
 * Names the release of a track whose listens came without one, and sets the
 * track's own cover. A field left out keeps its value; `null` removes it.
 */
export const TrackUpdate = Schema.Struct({
  artist_name: Schema.NonEmptyString,
  track_name: Schema.NonEmptyString,
  release_name: Schema.optionalKey(Schema.NullOr(Schema.NonEmptyString)),
  cover_url: Schema.optionalKey(Schema.NullOr(AbsoluteUrl)),
})
export type TrackUpdate = typeof TrackUpdate.Type

export const TrackUpdates = Schema.Struct({
  tracks: Schema.Array(TrackUpdate).check(Schema.isMaxLength(1000)),
})

export const MissingCovers = Schema.Struct({
  payload: Schema.Struct({
    count: Schema.Int,
    offset: Schema.Int,
    total: Schema.Int,
    releases: Schema.Array(
      Schema.Struct({
        artist_name: Schema.String,
        release_name: Schema.String,
        listen_count: Schema.Int,
      }),
    ),
  }),
})
export type MissingCovers = typeof MissingCovers.Type

/**
 * Kiku's own endpoints, next to the ListenBrainz ones so a client uses the
 * same base URL and token. They let the owner's tools backfill release
 * MBIDs, album pages, and covers for releases that the Cover Art Archive
 * cannot show, and search music stores for covers by artist and title.
 */
export class KikuCovers extends HttpApiGroup.make('kiku', { topLevel: true })
  .add(
    HttpApiEndpoint.post('setCovers', '/covers', {
      payload: CoverUpdates,
      success: Schema.Struct({ status: Schema.Literal('ok') }),
    }),
    HttpApiEndpoint.post('setReleases', '/releases', {
      payload: ReleaseUpdates,
      success: Schema.Struct({ status: Schema.Literal('ok') }),
    }),
    HttpApiEndpoint.post('setTracks', '/tracks', {
      payload: TrackUpdates,
      success: Schema.Struct({ status: Schema.Literal('ok') }),
    }),
    // Releases without a release MBID or an owner's cover, most played first.
    HttpApiEndpoint.get('missingCovers', '/covers/missing', {
      query: {
        count: StatsQuery.count,
        offset: StatsQuery.offset,
      },
      success: MissingCovers,
    }),
    // Kiku also runs this every 10 minutes. Each run searches at most `count` releases.
    HttpApiEndpoint.post('lookUpCovers', '/covers/lookup', {
      query: {
        count: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))),
      },
      success: Schema.Struct({ looked_up: Schema.Int, found: Schema.Int }),
    }),
  )
  .middleware(ListenBrainzToken)
  .prefix(`${LISTENBRAINZ_PATH}/kiku`) {}

export class ListenBrainzApi extends HttpApi.make('listenbrainz')
  .add(ListenBrainzCore)
  .add(KikuCovers) {}
