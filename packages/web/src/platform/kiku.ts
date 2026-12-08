import * as DomainEffectUI from '@alchemy.run/domain/EffectUI'
import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { hashOf, TokenId } from '@kiku/domain/Token/Token.id'
import * as Effect from 'effect/Effect'

/**
 * The owner's Api as Effect UI services: a query per Kiku query, and a live
 * stream per view, so the tokens and the playing track update as they change.
 */
export const Kiku = DomainEffectUI.make(OwnerApi, { staleTime: '30 seconds' })

/**
 * A new token: an ID, a secret of 32 random bytes, and the secret's hash.
 * Only the hash reaches Kiku; the page shows the secret once.
 */
export const newToken = Effect.gen(function* () {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const secret = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const hash = yield* Effect.promise(() => hashOf(secret))
  return { tokenId: TokenId.make(crypto.randomUUID()), secret, hash }
})
