import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { TrackRelease } from './TrackRelease.aggregate.ts'

const Known = Schema.Struct({
  releaseName: Schema.NullOr(Schema.String),
  coverUrl: Schema.NullOr(Schema.String),
})

/**
 * The owner's release and cover for a track, for a track that is not in the
 * library yet, such as the one playing now. The library's own reads get the
 * same answer from D1.
 */
export class KnownTrack extends Domain.View('KnownTrack', {
  from: [TrackRelease],
  key: TrackRelease,
  state: Known,
  initial: { releaseName: null, coverUrl: null },
  evolve: {
    TrackReleaseSet: (s, e) => ({ ...s, releaseName: e.releaseName }),
    TrackCoverSet: (s, e) => ({ ...s, coverUrl: e.url }),
  },
}) {}

/** The track's own release name, else the owner's release for it, as the library reads it. */
export const releaseNameOf = (
  track: Readonly<{ releaseName: string | null }>,
  known: typeof Known.Type | null,
) =>
  (track.releaseName !== null && track.releaseName !== '' ? track.releaseName : null) ??
  known?.releaseName ??
  null
