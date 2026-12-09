import * as Domain from '@alchemy.run/domain'
import { owner, type Actor } from '@kiku/domain/Actor'
import { CurrentActor } from '@kiku/domain/CurrentActor.context'
import { NotSignedIn, OwnerSession } from '@kiku/domain/OwnerSession.middleware'
import { InvalidToken, ScrobblerSession } from '@kiku/domain/ScrobblerSession.middleware'
import * as Config from 'effect/Config'
import * as SecureRandom from 'effect/crypto/SecureRandom'
import * as Signature from 'effect/crypto/Signature'
import * as Effect from 'effect/Effect'
import * as FetchHttpClient from 'effect/http/FetchHttpClient'
import * as Headers from 'effect/http/Headers'
import * as Jwks from 'effect/jose/Jwks'
import * as Jwt from 'effect/jose/Jwt'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import * as Scope from 'effect/Scope'

export type AccessSettings = Readonly<{
  /** `https://<team>.cloudflareaccess.com`, the issuer of Access tokens. */
  teamDomain: string
  /** The Access application's audience tag. */
  aud: string
  ownerEmail: string
}>

const Claims = Schema.Struct({ email: Schema.String, exp: Schema.Int })

/** Refuse the sign-in, and log why: the owner sees only `NotSignedIn`. */
const refuse = (reason: string) =>
  Effect.logWarning(`Access sign-in refused: ${reason}`).pipe(
    Effect.andThen(Effect.fail(new NotSignedIn())),
  )

/**
 * Whether a request carries the owner's Cloudflare Access sign-in. Access
 * signs the owner in at the edge and forwards `Cf-Access-Jwt-Assertion`; the
 * Worker cannot read `ctx.access` because the website Worker forwards the
 * request through a service binding. The token must come from the team's
 * issuer, name this application's audience, and carry the owner's email.
 * Returns when the sign-in expires, in milliseconds.
 */
export const verifyOwner = Effect.fn(function* (
  settings: AccessSettings,
  headers: Headers.Headers,
) {
  const token = Headers.get(headers, 'cf-access-jwt-assertion')
  if (Option.isNone(token)) return yield* refuse('the request has no Access token')
  const { claims } = yield* Jwt.verifyWithKeySet(Claims, token.value, {
    issuer: settings.teamDomain,
    audience: settings.aud,
    algorithms: ['RS256'],
  }).pipe(Effect.catch((error) => refuse(error.message)))
  if (claims.email.toLowerCase() !== settings.ownerEmail.toLowerCase()) {
    return yield* refuse('the Access token is for another email')
  }
  return claims.exp * 1000
})

/**
 * The team's signing keys, cached for the life of `scope`. Redirects fail, so
 * a key set can only come from the configured URL.
 */
export const accessKeys = (teamDomain: string, scope: Scope.Scope) =>
  Jwks.makeRemote({ url: `${teamDomain}/cdn-cgi/access/certs` }).pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }),
    Effect.provideService(Scope.Scope, scope),
    Effect.orDie,
  )

/**
 * The settings the stack binds to the Worker. They are read per request,
 * because the bindings exist only once the Worker runs. `ACCESS_DEV_OWNER` is
 * set only under `alchemy dev`, which has no Access.
 */
const AccessConfig = Config.all({
  devOwner: Config.Boolean('ACCESS_DEV_OWNER').pipe(Config.withDefault(false)),
  teamDomain: Config.String('ACCESS_TEAM_DOMAIN').pipe(Config.withDefault('')),
  aud: Config.String('ACCESS_AUD').pipe(Config.withDefault('')),
  ownerEmail: Config.String('OWNER_EMAIL').pipe(Config.withDefault('')),
})

/**
 * The {@link OwnerSession} middleware: provides the owner as the actor, or
 * fails with `NotSignedIn`. Its verdict holds until the Access token expires,
 * so a live read left open is judged again then. Without Access settings
 * every call is refused, except under `alchemy dev`.
 */
export const OwnerSessionLive = Layer.effect(
  OwnerSession,
  Effect.gen(function* () {
    // The key sets live as long as the isolate. The layer's own scope closes
    // once the Worker's init effect returns, and a key set on a closed scope
    // refuses every token.
    const scope = yield* Scope.make()
    const keySets = new Map<string, Jwks.Jwks['Service']>()
    const keysFor = Effect.fn(function* (teamDomain: string) {
      const known = keySets.get(teamDomain)
      if (known !== undefined) return known
      const keys = yield* accessKeys(teamDomain, scope)
      keySets.set(teamDomain, keys)
      return keys
    })
    return Effect.fn(function* (effect, { headers }) {
      const config = yield* AccessConfig.pipe(Effect.orDie)
      if (!config.devOwner) {
        if (config.teamDomain === '' || config.aud === '' || config.ownerEmail === '') {
          return yield* new NotSignedIn()
        }
        const expires = yield* verifyOwner(config, headers).pipe(
          Effect.provideService(Jwks.Jwks, yield* keysFor(config.teamDomain)),
          Effect.provide(Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto))),
        )
        yield* Domain.setExpiry(expires)
      }
      return yield* Effect.provideService(effect, CurrentActor, owner)
    })
  }),
)

/**
 * A {@link ScrobblerSession} that trusts its caller and acts as `actor`. Code
 * in the Worker provides it to `ScrobblerApi.clientInProcess` after it has
 * checked the caller itself: the ListenBrainz endpoints after the token, the
 * cover search as Kiku.
 */
export const actingAs = (actor: Actor) =>
  Layer.succeed(ScrobblerSession, (effect) => Effect.provideService(effect, CurrentActor, actor))

/** A {@link ScrobblerSession} for callers without a token: public reads only. */
export const anonymous = Layer.succeed(ScrobblerSession, () => Effect.fail(new InvalidToken()))
