import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { AbsoluteUrl, ReleaseId, ReleaseMbid } from './ReleaseCover.id.ts'

/** The owner's release MBID and album page for a release, after the change. `null` clears one. */
export class ReleaseSet extends Domain.Event('ReleaseSet', {
  artistName: Schema.String,
  releaseName: Schema.String,
  releaseMbid: Schema.NullOr(Schema.String),
  pageUrl: Schema.NullOr(Schema.String),
}) {}

/**
 * Set the owner's release MBID or album page for a release. The owner's MBID
 * wins over the one in the listens. A field that is left out keeps its value.
 * The owner's tools send it with a scrobbler token.
 */
export class SetRelease extends Domain.Command('SetRelease', {
  middleware: [ScrobblerSession],
  input: {
    release: ReleaseId,
    artistName: Schema.NonEmptyString,
    releaseName: Schema.NonEmptyString,
    releaseMbid: Schema.optionalKey(Schema.NullOr(ReleaseMbid)),
    pageUrl: Schema.optionalKey(Schema.NullOr(AbsoluteUrl)),
  },
  events: [ReleaseSet],
  rejects: [NotPermitted],
}) {}
