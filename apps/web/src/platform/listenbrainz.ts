import { Context, Effect, Layer } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientResponse } from 'effect/http'
import { ApiError, LISTENBRAINZ_PATH, ListenBrainz } from '@kiku/rpc'

/**
 * Reads the owner's listens through the same public ListenBrainz endpoint a
 * scrobbler or the music site uses, so the page shows what clients see.
 */
export class ListenBrainzClient extends Context.Service<
  ListenBrainzClient,
  Readonly<{
    listens: (userName: string, count: number) => Effect.Effect<ListenBrainz.Listens, ApiError>
  }>
>()('kiku/web/ListenBrainzClient') {
  static readonly layer = Layer.effect(
    ListenBrainzClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      return ListenBrainzClient.of({
        listens: (userName, count) =>
          client
            .get(`${LISTENBRAINZ_PATH}/user/${encodeURIComponent(userName)}/listens`, {
              urlParams: { count },
            })
            .pipe(
              Effect.flatMap(HttpClientResponse.filterStatusOk),
              Effect.flatMap(HttpClientResponse.schemaBodyJson(ListenBrainz.Listens)),
              Effect.mapError((error) => new ApiError({ message: error.message })),
            ),
      })
    }),
  ).pipe(Layer.provide(FetchHttpClient.layer))
}
