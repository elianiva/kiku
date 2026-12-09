import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { AbsoluteUrl, ReleaseId } from './ReleaseCover.id.ts'

/** The owner chose a cover for a release, or removed theirs with `url: null`. */
export class CoverSet extends Domain.Event('CoverSet', {
  artistName: Schema.String,
  releaseName: Schema.String,
  url: Schema.NullOr(Schema.String),
}) {}

/**
 * Set the owner's cover for a release that the Cover Art Archive cannot show.
 * The owner's tools send it with a scrobbler token.
 */
export class SetCover extends Domain.Command('SetCover', {
  middleware: [ScrobblerSession],
  input: {
    release: ReleaseId,
    artistName: Schema.NonEmptyString,
    releaseName: Schema.NonEmptyString,
    url: Schema.NullOr(AbsoluteUrl),
  },
  events: [CoverSet],
  rejects: [NotPermitted],
}) {}
