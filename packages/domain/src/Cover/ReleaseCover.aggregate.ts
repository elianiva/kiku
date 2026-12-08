import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { CoverLookedUp, RecordCoverLookup } from './RecordCoverLookup.command.ts'
import { ReleaseId } from './ReleaseCover.id.ts'
import { CoverSet, SetCover } from './SetCover.command.ts'

/**
 * The cover of one release: the owner's own, and what Kiku's search found.
 * The owner's cover always wins, so a search never records over it.
 */
export class ReleaseCover extends Domain.Aggregate('ReleaseCover', {
  id: ReleaseId,
  state: Schema.Struct({
    ownerUrl: Schema.NullOr(Schema.String),
    foundUrl: Schema.NullOr(Schema.String),
  }),
  initial: { ownerUrl: null, foundUrl: null },
  commands: [SetCover, RecordCoverLookup],
  keyOf: (command) => command.release,
  decide: {
    SetCover: Effect.fn(function* (cover, cmd) {
      if ((yield* CurrentActor)._tag !== 'Scrobbler') return yield* new NotPermitted()
      if (cover.ownerUrl === cmd.url) return []
      return [
        new CoverSet({ artistName: cmd.artistName, releaseName: cmd.releaseName, url: cmd.url }),
      ]
    }),
    RecordCoverLookup: Effect.fn(function* (cover, cmd) {
      if ((yield* CurrentActor)._tag !== 'System') return yield* new NotPermitted()
      if (cover.ownerUrl !== null) return []
      return [
        new CoverLookedUp({
          artistName: cmd.artistName,
          releaseName: cmd.releaseName,
          url: cmd.url,
        }),
      ]
    }),
  },
  evolve: {
    CoverSet: (s, e) => ({ ...s, ownerUrl: e.url }),
    CoverLookedUp: (s, e) => ({ ...s, foundUrl: e.url }),
  },
}) {}
