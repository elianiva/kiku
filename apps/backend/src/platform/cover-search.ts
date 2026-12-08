import { Duration, Effect, Layer, Option, Schema } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import {
  CoverSearch,
  CoverSearchError,
  pickCover,
  type Candidate,
} from '../contexts/listens/cover-lookup.ts'
import type { Release } from '../contexts/listens/store.ts'

const DeezerAlbums = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      cover_big: Schema.NullOr(Schema.String),
      artist: Schema.Struct({ name: Schema.String }),
    }),
  ),
})

const ItunesAlbums = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      artistName: Schema.String,
      collectionName: Schema.String,
      artworkUrl100: Schema.optionalKey(Schema.String),
    }),
  ),
})

const TIMEOUT = Duration.seconds(5)

/**
 * `CoverSearch` over two keyless music store APIs. Deezer names artists in
 * Latin script, such as `Nightcord at 25:00`; the iTunes stores name some in
 * Japanese, such as `25時、ナイトコードで。`. Searching both finds more
 * releases. The first source with a matching album wins, so most releases
 * cost one request.
 */
export const CoverSearchLive = Layer.effect(
  CoverSearch,
  Effect.gen(function* () {
    const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk)

    const fetchJson = <S extends Schema.Top & { readonly DecodingServices: never }>(
      source: string,
      request: HttpClientRequest.HttpClientRequest,
      schema: S,
    ) =>
      client.execute(request).pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
        Effect.timeout(TIMEOUT),
        Effect.mapError((error) => new CoverSearchError({ source, message: String(error) })),
      )

    const deezer = (release: Release) =>
      fetchJson(
        'deezer',
        HttpClientRequest.get('https://api.deezer.com/search/album').pipe(
          HttpClientRequest.setUrlParams({
            q: `${release.artistName} ${release.releaseName}`,
            limit: '10',
          }),
        ),
        DeezerAlbums,
      ).pipe(
        Effect.map((body) =>
          body.data.flatMap((album): Array<Candidate> =>
            album.cover_big
              ? [{ artistName: album.artist.name, releaseName: album.title, url: album.cover_big }]
              : [],
          ),
        ),
      )

    const itunes = (country: string) => (release: Release) =>
      fetchJson(
        `itunes-${country}`,
        HttpClientRequest.get('https://itunes.apple.com/search').pipe(
          HttpClientRequest.setUrlParams({
            term: `${release.artistName} ${release.releaseName}`,
            entity: 'album',
            country,
            limit: '10',
          }),
        ),
        ItunesAlbums,
      ).pipe(
        Effect.map((body) =>
          body.results.flatMap((album): Array<Candidate> =>
            album.artworkUrl100 === undefined
              ? []
              : [
                  {
                    artistName: album.artistName,
                    releaseName: album.collectionName,
                    // Apple serves the same artwork at any size named in the path.
                    url: album.artworkUrl100.replace(/\/100x100bb\./, '/600x600bb.'),
                  },
                ],
          ),
        ),
      )

    const sources = [deezer, itunes('JP'), itunes('US')]

    const find = Effect.fn('CoverSearch.find')(function* (release: Release) {
      for (const source of sources) {
        const found = pickCover(release, yield* source(release))
        if (Option.isSome(found)) return found
      }
      return Option.none<string>()
    })

    return CoverSearch.of({ find })
  }),
).pipe(Layer.provide(FetchHttpClient.layer))
