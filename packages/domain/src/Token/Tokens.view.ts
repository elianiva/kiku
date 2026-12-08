import * as Domain from '@alchemy.run/domain'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { ListeningDay } from '../Library/ListeningDay.aggregate.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { OWNER } from '../Owner.ts'
import { OwnerSession } from '../OwnerSession.middleware.ts'
import { Player } from '../Player/Player.aggregate.ts'
import { ScrobblerToken } from './ScrobblerToken.aggregate.ts'
import { TokenId } from './Token.id.ts'

export const TokenSummary = Schema.Struct({
  tokenId: TokenId,
  label: Schema.String,
  /** Unix seconds. */
  issuedAt: Schema.Int,
  /** When a scrobbler last sent listens or a playing track with it. */
  lastUsedAt: Schema.NullOr(Schema.Int),
})
export type TokenSummary = typeof TokenSummary.Type

const seconds = (at: DateTime.Utc) => Math.floor(DateTime.toEpochMillis(at) / 1000)

type State = Readonly<{ tokens: ReadonlyArray<TokenSummary> }>

const used = (s: State, tokenId: TokenId, at: DateTime.Utc): State => ({
  tokens: s.tokens.map((token) =>
    token.tokenId === tokenId ? { ...token, lastUsedAt: seconds(at) } : token,
  ),
})

/** The owner's tokens that still work, newest first, with when each was last used. */
export class Tokens extends Domain.View('Tokens', {
  from: [ScrobblerToken, ListeningDay, Player],
  key: Schema.Literal(OWNER),
  keyOf: {
    TokenIssued: () => OWNER,
    TokenRevoked: () => OWNER,
    ListensRecorded: () => OWNER,
    PlayingNowReported: () => OWNER,
  },
  middleware: [OwnerSession],
  rejects: [NotPermitted],
  state: Schema.Struct({ tokens: Schema.Array(TokenSummary) }),
  initial: { tokens: [] },
  evolve: {
    TokenIssued: (s, e, { source, at }) => ({
      tokens: [
        { tokenId: source.id, label: e.label, issuedAt: seconds(at), lastUsedAt: null },
        ...s.tokens,
      ],
    }),
    TokenRevoked: (s, _, { source }) => ({
      tokens: s.tokens.filter((token) => token.tokenId !== source.id),
    }),
    ListensRecorded: (s, e, { at }) => used(s, e.tokenId, at),
    PlayingNowReported: (s, e, { at }) => used(s, e.tokenId, at),
  },
}) {}

/** Only the owner reads the tokens. */
export const TokensLive = Tokens.toLayer(
  Effect.succeed(
    Effect.fn(function* () {
      if ((yield* CurrentActor)._tag !== 'Owner') return yield* new NotPermitted()
    }),
  ),
)
