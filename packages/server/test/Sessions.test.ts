import { OwnerSession } from '@kiku/domain/OwnerSession.middleware'
import * as Effect from 'effect/Effect'
import * as Headers from 'effect/http/Headers'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { OwnerSessionLive } from '../src/Sessions.ts'

const TEAM = 'https://team.cloudflareaccess.com'
const AUD = 'kiku-aud'
const OWNER = 'owner@example.com'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

const keys = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)
const publicJwk = await crypto.subtle.exportKey('jwk', keys.publicKey)

const accessToken = async (claims: object) => {
  const input = `${encode({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${encode(claims)}`
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    keys.privateKey,
    new TextEncoder().encode(input),
  )
  return `${input}.${Buffer.from(signature).toString('base64url')}`
}

beforeAll(() => {
  vi.stubEnv('ACCESS_TEAM_DOMAIN', TEAM)
  vi.stubEnv('ACCESS_AUD', AUD)
  vi.stubEnv('OWNER_EMAIL', OWNER)
  vi.stubGlobal('fetch', async (input: Request | URL | string) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url !== `${TEAM}/cdn-cgi/access/certs`) return new Response(null, { status: 404 })
    const response = Response.json({
      keys: [{ ...publicJwk, kid: 'k1', alg: 'RS256', use: 'sig' }],
    })
    Object.defineProperty(response, 'url', { value: url })
    return response
  })
})
afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

// The Worker builds its layers while its init effect runs, and serves requests
// after that effect has returned and closed the layer's scope.
test('the owner signs in on a request that arrives after the Worker started', async () => {
  const middleware = await Effect.runPromise(
    Effect.service(OwnerSession).pipe(Effect.provide(OwnerSessionLive)),
  )
  const call = async (claims: object) =>
    Effect.runPromiseExit(
      Effect.scoped(
        middleware(
          Effect.succeed('served') as never,
          {
            headers: Headers.fromInput({ 'cf-access-jwt-assertion': await accessToken(claims) }),
          } as never,
        ),
      ),
    )
  const now = Math.floor(Date.now() / 1000)
  const claims = { iss: TEAM, aud: [AUD], email: OWNER, iat: now, nbf: now, exp: now + 3600 }

  expect(await call(claims)).toMatchObject({ _tag: 'Success', value: 'served' })
  expect(await call({ ...claims, email: 'someone@example.com' })).toMatchObject({
    _tag: 'Failure',
  })
})
