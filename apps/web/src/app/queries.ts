import { Effect, Schema } from 'effect'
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

export class RecentListens extends Query.Service<RecentListens>()('kiku/RecentListens', {
  args: { userName: Schema.String },
  success: ListenBrainz.Listens,
  error: ApiError,
  staleTime: '30 seconds',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenBrainzClient
      return ({ userName }) => client.listens(userName, 10)
    }),
  )
}
