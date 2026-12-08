import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { AlreadyIssued, IssueToken, TokenIssued } from './IssueToken.command.ts'
import { NotIssued, RevokeToken, TokenRevoked } from './RevokeToken.command.ts'
import { TokenHash, TokenId } from './Token.id.ts'

const Issued = { label: Schema.String, hash: TokenHash }

const TokenState = Schema.Union([
  Schema.TaggedStruct('Unissued', {}),
  Schema.TaggedStruct('Active', Issued),
  Schema.TaggedStruct('Revoked', Issued),
])

const asOwner = Effect.fn(function* () {
  if ((yield* CurrentActor)._tag !== 'Owner') return yield* new NotPermitted()
})

/** One scrobbler token: issued once, then revoked at most once. */
export class ScrobblerToken extends Domain.Aggregate('ScrobblerToken', {
  id: TokenId,
  state: TokenState,
  initial: { _tag: 'Unissued' },
  transitions: {
    ARevokedTokenStaysRevoked: ({ before, after }) =>
      before._tag !== 'Revoked' || after._tag === 'Revoked',
  },
  commands: [IssueToken, RevokeToken],
  keyOf: (command) => command.tokenId,
  decide: {
    IssueToken: Effect.fn(function* (token, cmd) {
      yield* asOwner()
      if (token._tag !== 'Unissued') return yield* new AlreadyIssued()
      return [new TokenIssued({ label: cmd.label, hash: cmd.hash })]
    }),
    RevokeToken: Effect.fn(function* (token) {
      yield* asOwner()
      if (token._tag === 'Unissued') return yield* new NotIssued()
      return token._tag === 'Revoked' ? [] : [new TokenRevoked({ hash: token.hash })]
    }),
  },
  evolve: {
    TokenIssued: (_, e) => ({ _tag: 'Active' as const, label: e.label, hash: e.hash }),
    TokenRevoked: (s) => (s._tag === 'Active' ? { ...s, _tag: 'Revoked' as const } : s),
  },
}) {}
