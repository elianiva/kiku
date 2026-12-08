import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { ListenLog } from './ListenLog.projection.ts'
import { LibraryStore } from './LibraryStore.ts'
import { Bucket, bucketsFor, StatsRange } from './Range.ts'
import { RankingFields, windowNow } from './Stats.ts'

/** Listens per day, week, or month across a range, oldest first, for a chart. */
export class ListeningActivity extends Domain.Query('ListeningActivity', {
  input: { range: StatsRange },
  success: Schema.Struct({
    ...RankingFields,
    buckets: Schema.Array(Schema.Struct({ ...Bucket.fields, listenCount: Schema.Int })),
  }),
  waitsFor: [ListenLog],
}) {}

export const ListeningActivityLive = ListeningActivity.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* ({ range }) {
      const { window, computedAt } = yield* windowNow(range)
      const days = yield* store.dailyCounts(window)
      const { oldest } = yield* store.summary
      const buckets = bucketsFor(range, window, oldest).map((bucket) => ({
        ...bucket,
        listenCount: days
          .filter((day) => day.day >= bucket.from && day.day <= bucket.to)
          .reduce((sum, day) => sum + day.listenCount, 0),
      }))
      return { window, computedAt, buckets }
    })
  }),
)
