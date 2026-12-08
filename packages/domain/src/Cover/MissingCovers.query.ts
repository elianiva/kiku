import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { ListenLog } from '../Library/ListenLog.projection.ts'
import { LibraryStore, Ranked, ReleaseListens } from '../Library/LibraryStore.ts'
import { CoverLog } from './CoverLog.projection.ts'

/** Releases with neither a release MBID nor a cover, most played first. */
export class MissingCovers extends Domain.Query('MissingCovers', {
  input: {
    count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
    offset: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  },
  success: Ranked(ReleaseListens),
  waitsFor: [ListenLog, CoverLog],
}) {}

export const MissingCoversLive = MissingCovers.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* ({ count, offset }) {
      return yield* store.releasesWithoutCover({ count, offset })
    })
  }),
)
