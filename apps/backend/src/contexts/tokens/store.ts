import { Context, type Effect } from 'effect'

/** Times are Unix seconds. */
export type TokenSummary = Readonly<{
  id: string
  label: string
  createdAt: number
  lastUsedAt: number | null
}>

/**
 * Scrobbler tokens. The store generates each secret and keeps only its hash,
 * so `create` is the one place the secret is visible. Storage failures are
 * defects.
 */
export class TokenStore extends Context.Service<
  TokenStore,
  Readonly<{
    create: (
      label: string,
      now: number,
    ) => Effect.Effect<Readonly<{ summary: TokenSummary; token: string }>>
    list: Effect.Effect<ReadonlyArray<TokenSummary>>
    /** `false` when no token had that ID. */
    revoke: (id: string) => Effect.Effect<boolean>
    /** Checks a secret and records the use. `false` when no token matches. */
    authenticate: (token: string, now: number) => Effect.Effect<boolean>
  }>
>()('kiku/backend/TokenStore') {}
