import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { LibraryStore, OwnedTrack } from './LibraryStore.ts'
import { TrackReleaseLog } from './TrackReleaseLog.projection.ts'

/**
 * The owner's release and cover for a track, for a track that is not in the
 * library yet, such as the one playing now. It reads the library in D1, so
 * the model keeps no copy that a deploy would have to backfill.
 */
export class KnownTrack extends Domain.Query('KnownTrack', {
  input: { artistName: Schema.NonEmptyString, trackName: Schema.NonEmptyString },
  success: OwnedTrack,
  waitsFor: [TrackReleaseLog],
}) {}

export const KnownTrackLive = KnownTrack.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* (track) {
      return yield* store.ownedTrack(track)
    })
  }),
)

/** The track's own release name, else the owner's release for it, as the library reads it. */
export const releaseNameOf = (
  track: Readonly<{ releaseName: string | null }>,
  owned: OwnedTrack | null,
) =>
  (track.releaseName !== null && track.releaseName !== '' ? track.releaseName : null) ??
  owned?.releaseName ??
  null
