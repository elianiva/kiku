import * as Cloudflare from '@alchemy.run/cloudflare'
import { OwnerProfile } from '@kiku/domain/Owner'
import { LISTENBRAINZ_PATH } from '@kiku/domain/Paths'
import * as Alchemy from 'alchemy'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

/**
 * Kiku serves one person on one hostname. `ownerName` is the ListenBrainz
 * user name in API paths. The owner's email, the only Cloudflare Access
 * identity that may sign in, comes from `OWNER_EMAIL` at deploy, so it stays
 * out of the repository.
 */
export const SITE = {
  domain: 'kiku.elianiva.com',
  accessTeamDomain: 'https://elianiva.cloudflareaccess.com',
  ownerName: 'elianiva',
}

export const OwnerProfileLive = Layer.succeed(OwnerProfile, { userName: SITE.ownerName })

/**
 * Cloudflare Access in front of the whole hostname, and the bindings the
 * Worker checks its tokens against. Only the owner signs in. Scrobblers cannot
 * sign in to Access, so a more specific application bypasses it for the
 * ListenBrainz API, which checks its own tokens. `LISTENBRAINZ_PATH` ends in
 * `/1`; the bypass covers its parent. `alchemy dev` has no Access, so there
 * the owner's Api trusts every local caller.
 */
export const OwnerAccess = Effect.gen(function* () {
  if (yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)) return { ACCESS_DEV_OWNER: 'true' }
  const ownerEmail = process.env.OWNER_EMAIL
  if (ownerEmail === undefined || ownerEmail === '') {
    return yield* Effect.die(new Error('Set OWNER_EMAIL before you deploy.'))
  }
  const owner = yield* Cloudflare.Access.Application('OwnerAccess', {
    type: 'self_hosted',
    domain: SITE.domain,
    sessionDuration: '720h',
    policies: [{ decision: 'allow', include: [{ email: ownerEmail }] }],
  })
  yield* Cloudflare.Access.Application('ScrobblerBypass', {
    type: 'self_hosted',
    domain: `${SITE.domain}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`,
    policies: [{ decision: 'bypass', include: ['everyone'] }],
  })
  return {
    OWNER_EMAIL: ownerEmail,
    ACCESS_TEAM_DOMAIN: SITE.accessTeamDomain,
    ACCESS_AUD: owner.aud,
  }
})
