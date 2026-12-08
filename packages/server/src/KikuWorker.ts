import * as Cloudflare from '@alchemy.run/cloudflare'
import type { Internals } from '@alchemy.run/domain/Model'
import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare'
import { Kiku, KikuHandlers } from '@kiku/domain/Kiku.model'
import type { LibraryStore } from '@kiku/domain/Library/LibraryStore'
import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { LISTENBRAINZ_PATH, OWNER_API_PATH } from '@kiku/domain/Paths'
import { Stack } from 'alchemy/Stack'
import * as Effect from 'effect/Effect'
import * as HttpRouter from 'effect/http/HttpRouter'
import { HttpServerRequest } from 'effect/http/HttpServerRequest'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'
import * as Etag from 'effect/http/Etag'
import * as HttpPlatform from 'effect/http/HttpPlatform'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import { COVER_LOOKUP_BATCH, lookUpCovers } from './Cover/CoverLookup.ts'
import type { CoverSearch } from './Cover/CoverSearch.ts'
import { StoreCoverSearch } from './Cover/StoreCoverSearch.ts'
import { D1LibraryStore } from './Library/D1LibraryStore.ts'
import { ListenBrainzRoutes } from './ListenBrainz/ListenBrainzHandlers.ts'
import { OwnerSessionLive } from './Sessions.ts'
import { OwnerAccess, OwnerProfileLive } from './Site.ts'

/**
 * Everything the Worker serves: the owner's session, and Kiku hosted on
 * Durable Objects, with the library in D1. Swap
 * `DomainCloudflare.layerDurableObjects()` for `Domain.InMemory` and nothing
 * else changes.
 */
const KikuLive = Layer.mergeAll(
  OwnerSessionLive,
  StoreCoverSearch,
  Cloudflare.CronEventSourceLive,
).pipe(
  Layer.provideMerge(Kiku.layer(KikuHandlers)),
  Layer.provideMerge(Layer.mergeAll(D1LibraryStore, OwnerProfileLive)),
  Layer.provide(
    Layer.mergeAll(DomainCloudflare.layerDurableObjects(), Cloudflare.D1.QueryDatabaseBinding),
  ),
)

/**
 * The Worker's settings. They are read again inside the running Worker, which
 * already has the Access bindings, so the applications are declared only
 * while the stack plans.
 */
const props = Effect.gen(function* () {
  const deploying =
    !globalThis.__ALCHEMY_RUNTIME__ && Option.isSome(yield* Effect.serviceOption(Stack))
  return {
    main: import.meta.url,
    // A stable local URL for the website's service binding. The website takes 5173.
    dev: { port: 1337 },
    env: deploying ? yield* OwnerAccess : {},
    // Sampling at 0.1 keeps one request in ten. Raise it while you debug a request.
    observability: {
      enabled: true,
      headSamplingRate: 0.1,
      logs: { enabled: true, invocationLogs: true, headSamplingRate: 0.1, persist: true },
    },
    // The website reaches the API through its service binding only, so there
    // is no public URL that skips Access.
    workersDev: false,
  }
})

export default class KikuWorker extends Cloudflare.Worker<KikuWorker>()(
  'Api',
  props,
  Effect.gen(function* () {
    const ownerApi = yield* OwnerApi
    // Resolved once, at init: the ListenBrainz handlers call the model per request.
    const services = yield* Effect.context<Internals | LibraryStore | CoverSearch>()
    const listenBrainz = (yield* ListenBrainzRoutes.pipe(
      Layer.provide([HttpPlatform.layer, Etag.layer]),
      HttpRouter.toHttpEffect,
    )).pipe(Effect.provide(services))
    // Each run searches music stores for a few covers the library lacks.
    yield* Cloudflare.cron('*/10 * * * *', () =>
      lookUpCovers(COVER_LOOKUP_BATCH).pipe(Effect.asVoid),
    )
    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest
        const path = new URL(request.url, 'http://localhost').pathname
        if (path === OWNER_API_PATH || path.startsWith(`${OWNER_API_PATH}/`)) {
          return yield* ownerApi.fetch
        }
        if (path.startsWith(`${LISTENBRAINZ_PATH}/`)) return yield* listenBrainz
        return HttpServerResponse.text('Not found.', { status: 404 })
      }),
    }
  }).pipe(Effect.provide(KikuLive)),
) {}
