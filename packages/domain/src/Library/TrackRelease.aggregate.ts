import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { SetTrackRelease, TrackReleaseSet } from './SetTrackRelease.command.ts'
import { TrackId } from './TrackRelease.id.ts'

/** One track: the release the owner says it is on. */
export class TrackRelease extends Domain.Aggregate('TrackRelease', {
  id: TrackId,
  state: Schema.Struct({ releaseName: Schema.NullOr(Schema.String) }),
  initial: { releaseName: null },
  commands: [SetTrackRelease],
  keyOf: (command) => command.track,
  decide: {
    SetTrackRelease: Effect.fn(function* (track, cmd) {
      if ((yield* CurrentActor)._tag !== 'Scrobbler') return yield* new NotPermitted()
      if (track.releaseName === cmd.releaseName) return []
      return [
        new TrackReleaseSet({
          artistName: cmd.artistName,
          trackName: cmd.trackName,
          releaseName: cmd.releaseName,
        }),
      ]
    }),
  },
  evolve: {
    TrackReleaseSet: (_, e) => ({ releaseName: e.releaseName }),
  },
}) {}
