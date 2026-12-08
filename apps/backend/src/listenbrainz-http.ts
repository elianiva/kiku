import { Effect, Layer, Redacted } from 'effect'
import { HttpApiBuilder } from 'effect/http-api'
import { ListenBrainz } from '@kiku/rpc'
import { CoverLookup } from './contexts/listens/cover-lookup.ts'
import { Library } from './contexts/listens/library.ts'
import { Owner } from './contexts/owner/owner.ts'
import { authenticateScrobbler } from './contexts/tokens/scrobbler.ts'
import { TokenStore } from './contexts/tokens/store.ts'

/** Rejects a submission unless its `Authorization` header holds a live token. */
const TokenAuth = Layer.effect(
  ListenBrainz.ListenBrainzToken,
  Effect.gen(function* () {
    const tokens = yield* TokenStore
    return ListenBrainz.ListenBrainzToken.of({
      token: Effect.fn(function* (httpEffect, { credential }) {
        const valid = yield* authenticateScrobbler(Redacted.value(credential)).pipe(
          Effect.provideService(TokenStore, tokens),
        )
        if (!valid) {
          return yield* new ListenBrainz.Unauthorized({
            code: 401,
            error: 'Invalid authorization token.',
          })
        }
        return yield* httpEffect
      }),
    })
  }),
)

/**
 * The ListenBrainz endpoints over HTTP. Each handler forwards to the `Library`
 * context; this file only maps the wire shapes.
 */
export const ListenBrainzHandlers = HttpApiBuilder.group(
  ListenBrainz.ListenBrainzApi,
  'core',
  Effect.fn(function* (handlers) {
    const library = yield* Library
    const tokens = yield* TokenStore
    const owner = yield* Owner

    return handlers.handleAll({
      submitListens: ({ payload }) => library.submitListens(payload),
      validateToken: Effect.fn(function* ({ headers, query }) {
        const token = headers.authorization ?? query.token
        if (token === undefined) {
          return yield* new ListenBrainz.BadRequest({
            code: 400,
            error: 'You need to provide an Authorization token.',
          })
        }
        const valid = yield* authenticateScrobbler(token).pipe(
          Effect.provideService(TokenStore, tokens),
        )
        return valid
          ? { code: 200, message: 'Token valid.', valid, user_name: owner.userName }
          : { code: 200, message: 'Token invalid.', valid }
      }),
      listens: ({ params, query }) => library.listens(params.user_name, query),
      listenCount: ({ params }) => library.listenCount(params.user_name),
      playingNow: ({ params }) => library.playingNow(params.user_name),
      topArtists: ({ params, query }) => library.topArtists(params.user_name, query),
      topReleases: ({ params, query }) => library.topReleases(params.user_name, query),
      topRecordings: ({ params, query }) => library.topRecordings(params.user_name, query),
      listeningActivity: ({ params, query }) => library.listeningActivity(params.user_name, query),
    })
  }),
).pipe(Layer.provide(TokenAuth))

/** Releases one cover lookup run searches, so ten-minute runs stay under 20 store requests a minute. */
export const COVER_LOOKUP_BATCH = 5

/** Kiku's cover endpoints. The group's middleware already checked the token. */
export const KikuCoversHandlers = HttpApiBuilder.group(
  ListenBrainz.ListenBrainzApi,
  'kiku',
  Effect.fn(function* (handlers) {
    const library = yield* Library
    const lookup = yield* CoverLookup
    return handlers.handleAll({
      setCovers: ({ payload }) => library.setCovers(payload.covers),
      missingCovers: ({ query }) => library.missingCovers(query),
      lookUpCovers: ({ query }) =>
        lookup
          .run(query.count ?? COVER_LOOKUP_BATCH)
          .pipe(Effect.map(({ lookedUp, found }) => ({ looked_up: lookedUp, found }))),
    })
  }),
).pipe(Layer.provide(TokenAuth))

/** The routes, ready to merge into the API Worker's router. */
export const ListenBrainzRoutes = HttpApiBuilder.layer(ListenBrainz.ListenBrainzApi).pipe(
  Layer.provide(Layer.mergeAll(ListenBrainzHandlers, KikuCoversHandlers)),
)
