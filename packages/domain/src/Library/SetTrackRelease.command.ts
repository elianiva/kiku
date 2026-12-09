import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { TrackId } from './TrackRelease.id.ts'

/** The owner's release for a track, after the change. `null` removes it. */
export class TrackReleaseSet extends Domain.Event('TrackReleaseSet', {
  artistName: Schema.String,
  trackName: Schema.String,
  releaseName: Schema.NullOr(Schema.String),
}) {}

/**
 * Name the release of a track whose listens came without one. Listens that
 * carry a release name keep theirs. The owner's tools send it with a scrobbler
 * token.
 */
export class SetTrackRelease extends Domain.Command('SetTrackRelease', {
  middleware: [ScrobblerSession],
  input: {
    track: TrackId,
    artistName: Schema.NonEmptyString,
    trackName: Schema.NonEmptyString,
    releaseName: Schema.NullOr(Schema.NonEmptyString),
  },
  events: [TrackReleaseSet],
  rejects: [NotPermitted],
}) {}
