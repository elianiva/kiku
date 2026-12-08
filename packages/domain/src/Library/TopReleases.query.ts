import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { ListenLog } from './ListenLog.projection.ts'
import { LibraryStore, Ranked, ReleaseCount } from './LibraryStore.ts'
import { RankingFields, RankingInput, windowNow } from './Stats.ts'

/** The releases the owner played most in a range. Listens without a release are left out. */
export class TopReleases extends Domain.Query('TopReleases', {
  input: RankingInput,
  success: Schema.Struct({ ...RankingFields, ranked: Ranked(ReleaseCount) }),
  waitsFor: [ListenLog],
}) {}

export const TopReleasesLive = TopReleases.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* ({ range, count, offset }) {
      const { window, computedAt } = yield* windowNow(range)
      const ranked = yield* store.topReleases(window, { count, offset })
      return { window, computedAt, ranked }
    })
  }),
)
