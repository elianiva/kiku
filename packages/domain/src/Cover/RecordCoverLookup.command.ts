import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { ReleaseId } from './ReleaseCover.id.ts'

/** Kiku searched music stores for a release's cover. `url: null` means it found none. */
export class CoverLookedUp extends Domain.Event('CoverLookedUp', {
  artistName: Schema.String,
  releaseName: Schema.String,
  url: Schema.NullOr(Schema.String),
}) {}

/**
 * Record what a cover search found. Only Kiku's own search sends it, in
 * process, acting as the system.
 */
export class RecordCoverLookup extends Domain.Command('RecordCoverLookup', {
  middleware: [ScrobblerSession],
  input: {
    release: ReleaseId,
    artistName: Schema.NonEmptyString,
    releaseName: Schema.NonEmptyString,
    url: Schema.NullOr(Schema.String),
  },
  events: [CoverLookedUp],
  rejects: [NotPermitted],
}) {}
