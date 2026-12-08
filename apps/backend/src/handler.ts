import { D1Client } from '@effect/sql-d1'
import * as Sentry from '@sentry/cloudflare'
import { layerLogger, layerTracer } from '@sentry/effect'
import { Cause, ErrorReporter, Schema } from 'effect'
import { HttpServer } from 'effect/http'
import * as HttpRouter from 'effect/http/HttpRouter'
import * as Layer from 'effect/Layer'
import { RpcSerialization, RpcServer } from 'effect/rpc'
import { AccessOwner, Api, ApiError, RPC_PATH } from '@kiku/rpc'
import { Library } from './contexts/listens/library.ts'
import { Owner } from './contexts/owner/owner.ts'
import { SystemHandlers } from './contexts/system/handlers.ts'
import { TokensHandlers } from './contexts/tokens/handlers.ts'
import { ListenBrainzRoutes } from './listenbrainz-http.ts'
import { D1ListenStore } from './platform/d1-listen-store.ts'
import { D1TokenStore } from './platform/d1-token-store.ts'

/**
 * Sentry gets every failure Effect reports except `ApiError`: it is the declared
 * answer to a bad request, not a fault, so it stays out of the issue list. The
 * reporter hands a pretty-printed copy to its callback, so the decision reads the
 * original cause instead.
 */
const declaredAnswer = (cause: Cause.Cause<unknown>): boolean =>
  cause.reasons.every(
    (reason) =>
      Cause.isInterruptReason(reason) ||
      (Cause.isFailReason(reason) && Schema.is(ApiError)(reason.error)),
  )

const SentryErrors = ErrorReporter.layer(
  [
    ErrorReporter.make(({ cause, error }) => {
      if (declaredAnswer(cause)) return
      Sentry.captureException(error)
    }),
  ],
  { mergeWithExisting: true },
)

/** Effect spans become Sentry spans, and Effect logs reach Sentry next to the console. */
const SentryLive = Layer.mergeAll(SentryErrors, layerTracer, layerLogger)

/**
 * What the API Worker needs from its host. Stores and host adapters are chosen
 * here, never imported by a context. A test passes a SQLite-backed `db`, an
 * `access` layer with its own keys, and may replace a context's handler layer
 * without starting the Worker.
 */
export type HandlerInput = Readonly<{
  db: D1Database
  owner: Owner['Service']
  /** Guards the token procedures. See `platform/access.ts`. */
  access: Layer.Layer<AccessOwner>
  system?: typeof SystemHandlers
}>

export const handlerFor = (input: HandlerInput) => {
  const stores = Layer.mergeAll(D1ListenStore, D1TokenStore).pipe(
    Layer.provide(D1Client.layer({ db: input.db })),
    Layer.orDie,
  )
  const rpc = RpcServer.layerHttp({ group: Api, path: RPC_PATH, protocol: 'http' }).pipe(
    Layer.provide(Layer.mergeAll(input.system ?? SystemHandlers, TokensHandlers, input.access)),
    Layer.provideMerge(RpcSerialization.layerJson),
  )
  return HttpRouter.toWebHandler(
    Layer.mergeAll(rpc, ListenBrainzRoutes).pipe(
      Layer.provide(Library.layer),
      Layer.provide(Layer.mergeAll(stores, Layer.succeed(Owner, input.owner))),
      Layer.provide(HttpServer.layerServices),
      Layer.provide(SentryLive),
    ),
  )
}
