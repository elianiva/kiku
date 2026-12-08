import { Schema } from 'effect'
import { Rpc, RpcGroup, RpcMiddleware } from 'effect/rpc'
import { ApiError } from './errors.ts'

/**
 * Only the owner reaches these procedures. Cloudflare Access signs the owner in
 * at the edge, and the API Worker checks the Access token on every call.
 */
export class AccessOwner extends RpcMiddleware.Service<AccessOwner>()('kiku/rpc/AccessOwner', {
  error: ApiError,
}) {}

export const TokenSummary = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  createdAt: Schema.Int,
  lastUsedAt: Schema.NullOr(Schema.Int),
})
export type TokenSummary = typeof TokenSummary.Type

/** The secret appears here once. Kiku stores only its hash. */
export const CreatedToken = Schema.Struct({
  summary: TokenSummary,
  token: Schema.String,
})

export const Owner = Schema.Struct({
  userName: Schema.String,
  email: Schema.String,
})

export class TokensRpc extends RpcGroup.make(
  Rpc.make('ownerGet', { success: Owner, error: ApiError }),
  Rpc.make('tokensList', { success: Schema.Array(TokenSummary), error: ApiError }),
  Rpc.make('tokenCreate', {
    payload: { label: Schema.NonEmptyString },
    success: CreatedToken,
    error: ApiError,
  }),
  Rpc.make('tokenRevoke', {
    payload: { id: Schema.String },
    success: Schema.Void,
    error: ApiError,
  }),
).middleware(AccessOwner) {}
