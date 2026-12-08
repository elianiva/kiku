import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import { ListeningDay } from './ListeningDay.aggregate.ts'
import { LibraryStore } from './LibraryStore.ts'
import { ListensRecorded } from './RecordListens.command.ts'

/** Every recorded listen, one row each, in the library outside the model. */
export class ListenLog extends Domain.Projection('ListenLog', {
  from: [ListeningDay],
  key: ListeningDay,
  on: [ListensRecorded],
}) {}

/** Writes each batch of listens at once. The store drops a listen it already has. */
export const ListenLogLive = ListenLog.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* (batch) {
      yield* store.addListens(
        batch.flatMap(({ event }) =>
          event.listens.map((listen) => ({ listen, insertedAt: event.insertedAt })),
        ),
      )
    })
  }),
  { batch: { size: 20, wait: '1 second' } },
)
