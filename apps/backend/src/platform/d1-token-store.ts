import { Effect, Layer, Schema } from 'effect'
import { SqlClient } from 'effect/sql'
import { TokenStore, type TokenSummary } from '../contexts/tokens/store.ts'
import { sha256Hex } from './digest.ts'

const TokenRow = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  created_at: Schema.Int,
  last_used_at: Schema.NullOr(Schema.Int),
})
const decodeTokens = Schema.decodeUnknownEffect(Schema.Array(TokenRow))

const toSummary = (row: typeof TokenRow.Type): TokenSummary => ({
  id: row.id,
  label: row.label,
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
})

/**
 * `TokenStore` on D1. Secrets are random UUIDs, the format ListenBrainz uses,
 * and only their SHA-256 reaches the database.
 */
export const D1TokenStore = Layer.effect(
  TokenStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const create = Effect.fn('TokenStore.create')(function* (label: string, now: number) {
      const id = crypto.randomUUID()
      const token = crypto.randomUUID()
      const hash = yield* sha256Hex(token)
      yield* sql`
        INSERT INTO tokens (id, hash, label, created_at) VALUES (${id}, ${hash}, ${label}, ${now})
      `
      return { summary: { id, label, createdAt: now, lastUsedAt: null }, token }
    }, Effect.orDie)

    const list = sql`
      SELECT id, label, created_at, last_used_at FROM tokens ORDER BY created_at DESC, id
    `.pipe(
      Effect.flatMap(decodeTokens),
      Effect.map((rows) => rows.map(toSummary)),
      Effect.orDie,
      Effect.withSpan('TokenStore.list'),
    )

    const revoke = Effect.fn('TokenStore.revoke')(function* (id: string) {
      const deleted = yield* sql`DELETE FROM tokens WHERE id = ${id} RETURNING id`
      return deleted.length > 0
    }, Effect.orDie)

    const authenticate = Effect.fn('TokenStore.authenticate')(function* (
      token: string,
      now: number,
    ) {
      const hash = yield* sha256Hex(token)
      const used = yield* sql`
        UPDATE tokens SET last_used_at = ${now} WHERE hash = ${hash} RETURNING id
      `
      return used.length > 0
    }, Effect.orDie)

    return TokenStore.of({ create, list, revoke, authenticate })
  }),
)
