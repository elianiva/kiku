import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Scope from 'effect/Scope'
import { Redacted, Schema } from 'effect'
import { SecureRandom, Signature } from 'effect/crypto'
import { FetchHttpClient } from 'effect/http'
import { Jwk, Jwks, Jwt } from 'effect/jose'
import * as HttpRouter from 'effect/http/HttpRouter'
import { Rpc, RpcClient, RpcGroup, RpcSerialization, RpcServer } from 'effect/rpc'
import { expect, test } from 'vitest'
import { Api, ApiError, LISTENBRAINZ_PATH, RPC_PATH, SystemRpc } from '@kiku/rpc'
import { handlerFor } from './handler.ts'
import { AccessOwnerDev, AccessOwnerLive } from './platform/access.ts'
import { sqliteD1 } from './platform/sqlite-d1.ts'

const url = `http://api.test${RPC_PATH}`

const owner = { userName: 'elianiva', email: 'owner@example.com' }
const handler = handlerFor({ db: sqliteD1(), owner, access: AccessOwnerDev })

type WebHandler = Readonly<{
  handler: (request: Request) => Promise<Response>
}>

/**
 * Sends an RPC client's HTTP requests straight to a composed handler, so the
 * test covers request encoding, routing, the handler, and error mapping.
 */
const fetchThrough =
  (webHandler: WebHandler, headers: Record<string, string> = {}): typeof globalThis.fetch =>
  async (input, init) => {
    const request = new Request(input, init)
    for (const [name, value] of Object.entries(headers)) request.headers.set(name, value)
    return webHandler.handler(request)
  }

const protocol = RpcClient.layerProtocolHttp({ url }).pipe(
  Layer.provide(RpcSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
)

const run = <A, E>(
  webHandler: WebHandler,
  effect: Effect.Effect<A, E, RpcClient.Protocol | Scope.Scope>,
  headers: Record<string, string> = {},
) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide(protocol),
      Effect.provideService(FetchHttpClient.Fetch, fetchThrough(webHandler, headers)),
      Effect.scoped,
    ),
  )

test('the API Worker serves the shared RPC contract over HTTP', async () => {
  const response = await run(
    handler,
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Api)
      return yield* client.systemStatusGet()
    }),
  )

  expect(response).toEqual({ message: 'The API Worker is connected.' })
})

test('the composition root replaces one context with a fake handler layer', async () => {
  const fakeSystem = SystemRpc.toLayer(
    Effect.succeed(
      SystemRpc.of({
        systemStatusGet: () => Effect.succeed({ message: 'From the fake layer.' }),
      }),
    ),
  )

  const response = await run(
    handlerFor({ db: sqliteD1(), owner, access: AccessOwnerDev, system: fakeSystem }),
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Api)
      return yield* client.systemStatusGet()
    }),
  )

  expect(response).toEqual({ message: 'From the fake layer.' })
})

test('the API Worker rejects unknown paths', async () => {
  const response = await handler.handler(new Request('http://api.test/unknown', { method: 'POST' }))

  expect(response.status).toBe(404)
})

const failurePath = '/api/failure'

const FailureRpc = RpcGroup.make(
  Rpc.make('failure', {
    success: Schema.Void,
    error: ApiError,
  }),
)

const failureHandler = HttpRouter.toWebHandler(
  RpcServer.layerHttp({
    group: FailureRpc,
    path: failurePath,
    protocol: 'http',
  }).pipe(
    Layer.provide(
      FailureRpc.toLayer(
        Effect.succeed(
          FailureRpc.of({
            failure: () => Effect.fail(new ApiError({ message: 'Declared failure' })),
          }),
        ),
      ),
    ),
    Layer.provideMerge(RpcSerialization.layerJson),
  ),
)

test('a declared ApiError crosses the RPC transport', async () => {
  const failureProtocol = RpcClient.layerProtocolHttp({
    url: `http://api.test${failurePath}`,
  }).pipe(Layer.provide(RpcSerialization.layerJson), Layer.provide(FetchHttpClient.layer))

  const failure = await Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* RpcClient.make(FailureRpc)
      return yield* Effect.flip(client.failure())
    }).pipe(
      Effect.provide(failureProtocol),
      Effect.provideService(FetchHttpClient.Fetch, fetchThrough(failureHandler)),
      Effect.scoped,
    ),
  )

  expect(failure).toMatchObject({ _tag: 'ApiError', message: 'Declared failure' })
})

const teamDomain = 'https://kiku-test.cloudflareaccess.com'
const aud = 'kiku-owner-aud'
const crypto = Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto))

/** A stand-in for the Access team: its key pair, and a signer for its tokens. */
const accessTeam = Effect.gen(function* () {
  const pair = yield* Jwk.generateKeyPair({ algorithm: 'RS256', kid: 'team-key' })
  const privateKey = yield* Jwk.importPrivate(pair.privateKey, 'RS256')
  const Claims = Schema.Struct({
    email: Schema.String,
    iss: Schema.String,
    aud: Schema.String,
    iat: Schema.Int,
    exp: Schema.Int,
  })
  const now = Math.floor(Date.now() / 1000)
  const sign = (claims: Partial<typeof Claims.Type>) =>
    Jwt.sign(
      Claims,
      { email: owner.email, iss: teamDomain, aud, iat: now, exp: now + 3600, ...claims },
      privateKey,
    ).pipe(Effect.map((token) => Redacted.value(token)))
  return { keys: Jwks.layerLocal({ keys: [pair.publicKey] }), sign }
}).pipe(Effect.provide(crypto))

test('only the Access-signed owner reaches the token procedures', async () => {
  const team = await Effect.runPromise(accessTeam)
  const signed = (claims: Parameters<typeof team.sign>[0]) =>
    Effect.runPromise(Effect.provide(team.sign(claims), crypto))
  const live = handlerFor({
    db: sqliteD1(),
    owner,
    access: AccessOwnerLive({ teamDomain, aud, ownerEmail: owner.email }).pipe(
      Layer.provide(team.keys),
    ),
  })
  const list = (headers: Record<string, string>) =>
    run(
      live,
      Effect.gen(function* () {
        const client = yield* RpcClient.make(Api)
        return yield* client.tokensList().pipe(Effect.result)
      }),
      headers,
    )
  const header = async (claims: Parameters<typeof team.sign>[0]) => ({
    'cf-access-jwt-assertion': await signed(claims),
  })

  expect((await list({}))._tag).toBe('Failure')
  expect((await list(await header({ email: 'someone@example.com' })))._tag).toBe('Failure')
  expect((await list(await header({ aud: 'another-app' })))._tag).toBe('Failure')
  expect((await list(await header({ iss: 'https://evil.cloudflareaccess.com' })))._tag).toBe(
    'Failure',
  )
  expect((await list(await header({ exp: Math.floor(Date.now() / 1000) - 60 })))._tag).toBe(
    'Failure',
  )
  expect(await list(await header({ email: 'OWNER@example.com' }))).toMatchObject({
    _tag: 'Success',
    success: [],
  })
})

test('a token created on the token page authenticates a scrobbler until revoked', async () => {
  const shared = handlerFor({ db: sqliteD1(), owner, access: AccessOwnerDev })
  const validate = async (token: string) => {
    const response = await shared.handler(
      new Request(`http://api.test${LISTENBRAINZ_PATH}/validate-token`, {
        headers: { Authorization: `Token ${token}` },
      }),
    )
    return ((await response.json()) as { valid: boolean }).valid
  }

  const created = await run(
    shared,
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Api)
      return yield* client.tokenCreate({ label: 'Pano Scrobbler' })
    }),
  )
  const validBefore = await validate(created.token)
  const revokedTwice = await run(
    shared,
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Api)
      yield* client.tokenRevoke({ id: created.summary.id })
      return yield* client.tokenRevoke({ id: created.summary.id }).pipe(Effect.result)
    }),
  )

  expect(validBefore).toBe(true)
  expect(await validate(created.token)).toBe(false)
  expect(revokedTwice._tag).toBe('Failure')
})
