import * as Schema from 'effect/Schema'
import { TokenId } from './Token/Token.id.ts'

/**
 * Who is acting. Kiku has one owner, who signs in through Cloudflare Access.
 * Scrobblers act with one of the owner's tokens, and Kiku itself acts as the
 * system, such as when its cover search records what it found.
 */
export const Actor = Schema.Union([
  Schema.TaggedStruct('Owner', {}),
  Schema.TaggedStruct('Scrobbler', { tokenId: TokenId }),
  Schema.TaggedStruct('System', { name: Schema.String }),
])
export type Actor = typeof Actor.Type

export const owner: Actor = { _tag: 'Owner' }
export const scrobbler = (tokenId: TokenId): Actor => ({ _tag: 'Scrobbler', tokenId })
export const system = (name: string): Actor => ({ _tag: 'System', name })
