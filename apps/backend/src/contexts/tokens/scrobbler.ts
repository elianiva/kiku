import { Clock, Effect } from 'effect'
import { TokenStore } from './store.ts'

/**
 * Checks a scrobbler's `Authorization: Token <secret>` header. The prefix is
 * optional, because some clients send the bare token.
 */
export const authenticateScrobbler = Effect.fn('authenticateScrobbler')(function* (header: string) {
  const secret = header.replace(/^\s*token\s+/i, '').trim()
  if (secret === '') return false
  const tokens = yield* TokenStore
  const now = Math.floor((yield* Clock.currentTimeMillis) / 1000)
  return yield* tokens.authenticate(secret, now)
})
