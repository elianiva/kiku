import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { ListenLog } from './ListenLog.projection.ts'
import { LibraryStore, Ranked, ArtistCount } from './LibraryStore.ts'
import { RankingFields, RankingInput, windowNow } from './Stats.ts'

/** The artists the owner played most in a range. */
export class TopArtists extends Domain.Query('TopArtists', {
  input: RankingInput,
  success: Schema.Struct({ ...RankingFields, ranked: Ranked(ArtistCount) }),
  waitsFor: [ListenLog],
}) {}

export const TopArtistsLive = TopArtists.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* ({ range, count, offset }) {
      const { window, computedAt } = yield* windowNow(range)
      const ranked = yield* store.topArtists(window, { count, offset })
      return { window, computedAt, ranked }
    })
  }),
)
