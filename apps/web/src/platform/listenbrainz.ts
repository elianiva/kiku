import { Context, Effect, Layer, type Schema } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientResponse } from 'effect/http'
import { ApiError, LISTENBRAINZ_PATH } from '@kiku/rpc'

/**
 * Reads the owner's listens and stats through the same public ListenBrainz
 * endpoints a scrobbler or the music site uses, so the page shows what
 * clients see.
 */
export class ListenBrainzClient extends Context.Service<
  ListenBrainzClient,
  Readonly<{
    get: <S extends Schema.Top & { readonly DecodingServices: never }>(
      path: string,
      schema: S,
      params?: Readonly<Record<string, string | number>>,
    ) => Effect.Effect<S['Type'], ApiError>
  }>
>()('kiku/web/ListenBrainzClient') {
  static readonly layer = Layer.effect(
    ListenBrainzClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      return ListenBrainzClient.of({
        get: (path, schema, params = {}) =>
          client.get(`${LISTENBRAINZ_PATH}${path}`, { urlParams: params }).pipe(
            Effect.flatMap(HttpClientResponse.filterStatusOk),
            Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
            Effect.mapError((error) => new ApiError({ message: error.message })),
          ),
      })
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer))
}
