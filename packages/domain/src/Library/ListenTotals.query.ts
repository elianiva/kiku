import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import { ListenLog } from './ListenLog.projection.ts'
import { LibraryStore, ListenSummary } from './LibraryStore.ts'

/** How many listens the owner has, and the times of the newest and oldest. */
export class ListenTotals extends Domain.Query('ListenTotals', {
  input: {},
  success: ListenSummary,
  waitsFor: [ListenLog],
}) {}

export const ListenTotalsLive = ListenTotals.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* () {
      return yield* store.summary
    })
  }),
)
