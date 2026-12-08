import { Effect, Layer, Schema } from 'effect'
import { Query } from 'effect/ui'
import { ApiError, ListenBrainz, Owner, TokenSummary } from '@kiku/rpc'
import { ListenBrainzClient } from '../platform/listenbrainz.ts'
import { ApiRpc } from '../platform/rpc.ts'

/** Every query of tokens carries this tag, so a create or revoke refetches the list. */
export const TokensTag = Query.Tag('tokens')

/** One error type for the view: a transport failure reads like a declared one. */
export const toApiError = (error: { readonly _tag: string; readonly message: string }) =>
  error._tag === 'ApiError' ? (error as ApiError) : new ApiError({ message: error.message })

export class GetOwner extends Query.Service<GetOwner>()('kiku/GetOwner', {
  success: Owner,
  error: ApiError,
  staleTime: '1 hour',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const rpc = yield* ApiRpc
      return () => rpc.ownerGet().pipe(Effect.mapError(toApiError))
    }),
  )
}

export class ListTokens extends Query.Service<ListTokens>()('kiku/ListTokens', {
  success: Schema.Array(TokenSummary),
  error: ApiError,
  staleTime: '1 minute',
  tags: [TokensTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const rpc = yield* ApiRpc
      return () => rpc.tokensList().pipe(Effect.mapError(toApiError))
    }),
  )
}

const user = (userName: string) => `/user/${encodeURIComponent(userName)}`
const stats = (userName: string) => `/stats/user/${encodeURIComponent(userName)}`

/** Listens per page of the recent listens table. */
export const PAGE_SIZE = 20

/** `before` is the exclusive `max_ts` cursor; `null` asks for the newest listens. */
export class RecentListens extends Query.Service<RecentListens>()('kiku/RecentListens', {
  args: { userName: Schema.String, before: Schema.NullOr(Schema.Int), count: Schema.Int },
  success: ListenBrainz.Listens,
  error: ApiError,
  staleTime: '30 seconds',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName, before, count }) =>
        client.get(`${user(userName)}/listens`, ListenBrainz.Listens, {
          count,
          ...(before === null ? {} : { max_ts: before }),
        })
    }),
  )
}

/** Every listen the owner has, for the pager's position. */
export class ListenTotal extends Query.Service<ListenTotal>()('kiku/ListenTotal', {
  args: { userName: Schema.String },
  success: ListenBrainz.ListenCount,
  error: ApiError,
  staleTime: '30 seconds',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName }) =>
        client.get(`${user(userName)}/listen-count`, ListenBrainz.ListenCount)
    }),
  )
}

export class PlayingNow extends Query.Service<PlayingNow>()('kiku/PlayingNow', {
  args: { userName: Schema.String },
  success: ListenBrainz.PlayingNow,
  error: ApiError,
  staleTime: '30 seconds',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName }) => client.get(`${user(userName)}/playing-now`, ListenBrainz.PlayingNow)
    }),
  )
}

/** The ranges the page offers, as ListenBrainz names them. */
export const Range = Schema.Literals(['week', 'month', 'year', 'all_time'])
export type Range = typeof Range.Type

const StatsArgs = { userName: Schema.String, range: Range }
const TOP_COUNT = 10

export class TopArtists extends Query.Service<TopArtists>()('kiku/TopArtists', {
  args: StatsArgs,
  success: ListenBrainz.ArtistStats,
  error: ApiError,
  staleTime: '1 minute',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName, range }) =>
        client.get(`${stats(userName)}/artists`, ListenBrainz.ArtistStats, {
          range,
          count: TOP_COUNT,
        })
    }),
  )
}

export class TopReleases extends Query.Service<TopReleases>()('kiku/TopReleases', {
  args: StatsArgs,
  success: ListenBrainz.ReleaseStats,
  error: ApiError,
  staleTime: '1 minute',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName, range }) =>
        client.get(`${stats(userName)}/releases`, ListenBrainz.ReleaseStats, {
          range,
          count: TOP_COUNT,
        })
    }),
  )
}

export class TopRecordings extends Query.Service<TopRecordings>()('kiku/TopRecordings', {
  args: StatsArgs,
  success: ListenBrainz.RecordingStats,
  error: ApiError,
  staleTime: '1 minute',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName, range }) =>
        client.get(`${stats(userName)}/recordings`, ListenBrainz.RecordingStats, {
          range,
          count: TOP_COUNT,
        })
    }),
  )
}

export class Activity extends Query.Service<Activity>()('kiku/Activity', {
  args: StatsArgs,
  success: ListenBrainz.ListeningActivity,
  error: ApiError,
  staleTime: '1 minute',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName, range }) =>
        client.get(`${stats(userName)}/listening-activity`, ListenBrainz.ListeningActivity, {
          range,
        })
    }),
  )
}

/** Every query the page uses, with the clients they need. */
export const QueriesLive = Layer.mergeAll(
  GetOwner.layer,
  ListTokens.layer,
  Layer.mergeAll(
    RecentListens.layer,
    ListenTotal.layer,
    PlayingNow.layer,
    TopArtists.layer,
    TopReleases.layer,
    TopRecordings.layer,
    Activity.layer,
  ).pipe(Layer.provide(ListenBrainzClient.layer)),
)
