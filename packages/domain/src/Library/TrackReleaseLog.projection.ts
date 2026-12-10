import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import { LibraryStore } from './LibraryStore.ts'
import { TrackCoverSet } from './SetTrackCover.command.ts'
import { TrackReleaseSet } from './SetTrackRelease.command.ts'
import { TrackRelease } from './TrackRelease.aggregate.ts'

/** The owner's release and cover for each track, in the library next to the listens. */
export class TrackReleaseLog extends Domain.Projection('TrackReleaseLog', {
  from: [TrackRelease],
  key: TrackRelease,
  on: [TrackReleaseSet, TrackCoverSet],
}) {}

/** Applied in order, so a later release or cover for a track wins. */
export const TrackReleaseLogLive = TrackReleaseLog.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* (batch) {
      yield* Effect.forEach(batch, ({ event }) =>
        event._tag === 'TrackCoverSet'
          ? store.setTrackCover({
              artistName: event.artistName,
              trackName: event.trackName,
              url: event.url,
            })
          : store.setTrackRelease({
              artistName: event.artistName,
              trackName: event.trackName,
              releaseName: event.releaseName,
            }),
      )
    })
  }),
  { batch: { size: 50, wait: '1 second' } },
)
