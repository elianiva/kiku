import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { ListenLog } from './ListenLog.projection.ts'
import { LibraryStore, Ranked, RecordingCount } from './LibraryStore.ts'
import { RankingFields, RankingInput, windowNow } from './Stats.ts'

/** The tracks the owner played most in a range, by track and artist. */
export class TopRecordings extends Domain.Query('TopRecordings', {
  input: RankingInput,
  success: Schema.Struct({ ...RankingFields, ranked: Ranked(RecordingCount) }),
  waitsFor: [ListenLog],
}) {}

export const TopRecordingsLive = TopRecordings.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* ({ range, count, offset }) {
      const { window, computedAt } = yield* windowNow(range)
      const ranked = yield* store.topRecordings(window, { count, offset })
      return { window, computedAt, ranked }
    })
  }),
)
