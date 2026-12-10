import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { AbsoluteUrl } from '../Cover/ReleaseCover.id.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { TrackId } from './TrackRelease.id.ts'

/** The owner's cover for a track, after the change. `null` removes it. */
export class TrackCoverSet extends Domain.Event('TrackCoverSet', {
  artistName: Schema.String,
  trackName: Schema.String,
  url: Schema.NullOr(Schema.String),
}) {}

/**
 * Set the owner's cover for a track as a direct image URL, for tracks the
 * Cover Art Archive cannot show. It wins over the covers of the track's
 * release. The owner's tools send it with a scrobbler token.
 */
export class SetTrackCover extends Domain.Command('SetTrackCover', {
  middleware: [ScrobblerSession],
  input: {
    track: TrackId,
    artistName: Schema.NonEmptyString,
    trackName: Schema.NonEmptyString,
    url: Schema.NullOr(AbsoluteUrl),
  },
  events: [TrackCoverSet],
  rejects: [NotPermitted],
}) {}
