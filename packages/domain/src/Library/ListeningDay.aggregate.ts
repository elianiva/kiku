import * as Domain from '@alchemy.run/domain'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { DayId, dayOf } from './ListeningDay.id.ts'
import { ListenOutsideDay, ListensRecorded, RecordListens } from './RecordListens.command.ts'
import { listenKey } from './Track.ts'

const DayState = Schema.Struct({
  /** The key of every listen recorded on this day. See `listenKey`. */
  heard: Schema.Array(Schema.String),
})

/**
 * The owner's listens on one UTC day. One instance per day keeps each small,
 * and it alone decides whether a listen is new, so the same listen sent twice,
 * by one scrobbler or by two, is recorded once.
 */
export class ListeningDay extends Domain.Aggregate('ListeningDay', {
  id: DayId,
  state: DayState,
  initial: { heard: [] },
  invariants: {
    EachListenOnce: (day) => new Set(day.heard).size === day.heard.length,
  },
  commands: [RecordListens],
  keyOf: (command) => command.day,
  decide: {
    RecordListens: Effect.fn(function* (day, cmd, { now }) {
      const actor = yield* CurrentActor
      if (actor._tag !== 'Scrobbler') return yield* new NotPermitted()
      const outside = cmd.listens.find((listen) => dayOf(listen.listenedAt) !== cmd.day)
      if (outside !== undefined) {
        return yield* new ListenOutsideDay({ listenedAt: outside.listenedAt })
      }
      const heard = new Set(day.heard)
      const listens = cmd.listens.filter((listen) => {
        const key = listenKey(listen)
        if (heard.has(key)) return false
        heard.add(key)
        return true
      })
      if (listens.length === 0) return []
      return [
        new ListensRecorded({
          listens,
          tokenId: actor.tokenId,
          insertedAt: Math.floor(DateTime.toEpochMillis(now) / 1000),
        }),
      ]
    }),
  },
  evolve: {
    ListensRecorded: (day, e) => ({ heard: [...day.heard, ...e.listens.map(listenKey)] }),
  },
  reply: {
    RecordListens: (_, events) => ({
      recorded: events.reduce((sum, e) => sum + e.listens.length, 0),
    }),
  },
}) {}
