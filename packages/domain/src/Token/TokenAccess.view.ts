import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { ScrobblerToken } from './ScrobblerToken.aggregate.ts'
import { TokenHash, TokenId } from './Token.id.ts'

/**
 * Which token a secret's hash belongs to, and whether it still works. The
 * ListenBrainz endpoints read it to let a scrobbler in. No Api serves it.
 */
export class TokenAccess extends Domain.View('TokenAccess', {
  from: [ScrobblerToken],
  key: TokenHash,
  keyOf: {
    TokenIssued: ({ event }) => event.hash,
    TokenRevoked: ({ event }) => event.hash,
  },
  state: Schema.Struct({ tokenId: Schema.NullOr(TokenId), active: Schema.Boolean }),
  initial: { tokenId: null, active: false },
  evolve: {
    TokenIssued: (_, __, { source }) => ({ tokenId: source.id, active: true }),
    TokenRevoked: (s) => ({ ...s, active: false }),
  },
}) {}
