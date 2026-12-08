import { Effect, Layer, Option, Schema } from 'effect'
import { SecureRandom, Signature } from 'effect/crypto'
import { FetchHttpClient, Headers } from 'effect/http'
import { Jwks, Jwt } from 'effect/jose'
import { AccessOwner, ApiError } from '@kiku/rpc'

export type AccessConfig = Readonly<{
  /** `https://<team>.cloudflareaccess.com`, the issuer of Access tokens. */
  teamDomain: string
  /** The Access application's audience tag. */
  aud: string
  ownerEmail: string
}>

const Claims = Schema.Struct({ email: Schema.String })

const denied = () => new ApiError({ message: 'Sign in with Cloudflare Access as the owner.' })

/**
 * Lets a token procedure run only for the owner. Cloudflare Access signs the
 * owner in at the edge and forwards `Cf-Access-Jwt-Assertion`; the Worker
 * cannot read `ctx.access` because the website Worker forwards the request
 * through a service binding. The token must come from the team's issuer, name
 * this application's audience, and carry the owner's email.
 */
export const AccessOwnerLive = (config: AccessConfig) =>
  Layer.effect(
    AccessOwner,
    Effect.gen(function* () {
      const keys = yield* Effect.context<Jwks.Jwks | Signature.Signature>()
      return AccessOwner.of((effect, { headers }) =>
        Effect.gen(function* () {
          const token = Headers.get(headers, 'cf-access-jwt-assertion')
          if (Option.isNone(token)) return yield* denied()
          const verified = yield* Jwt.verifyWithKeySet(Claims, token.value, {
            issuer: config.teamDomain,
            audience: config.aud,
            algorithms: ['RS256'],
          }).pipe(Effect.provideContext(keys), Effect.mapError(denied))
          if (verified.claims.email.toLowerCase() !== config.ownerEmail.toLowerCase()) {
            return yield* denied()
          }
          return yield* effect
        }),
      )
    }),
  ).pipe(Layer.provide(Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto))))

/**
 * The team's signing keys, cached by `Jwks`. Redirects fail, so a key set can
 * only come from the configured URL.
 */
export const accessKeys = (teamDomain: string) =>
  Jwks.layerRemote({ url: `${teamDomain}/cdn-cgi/access/certs` }).pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: 'manual' })),
    Layer.orDie,
  )

/** Treats every caller as the owner. Only `alchemy dev` turns it on. */
export const AccessOwnerDev = Layer.succeed(
  AccessOwner,
  AccessOwner.of((effect) => effect),
)
