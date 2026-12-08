import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { ListenLog } from './ListenLog.projection.ts'
import { LibraryStore, StoredListen } from './LibraryStore.ts'

/**
 * The owner's listens, newest first. `before` pages back in time; `after`
 * returns the listens just after a time, still newest first.
 */
export class RecentListens extends Domain.Query('RecentListens', {
  input: {
    before: Schema.NullOr(Schema.Int),
    after: Schema.NullOr(Schema.Int),
    count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  },
  success: Schema.Struct({ listens: Schema.Array(StoredListen) }),
  waitsFor: [ListenLog],
}) {}

export const RecentListensLive = RecentListens.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* ({ before, after, count }) {
      const listens = yield* store.listens(
        after !== null ? { after, count } : before !== null ? { before, count } : { count },
      )
      return { listens }
    })
  }),
)
