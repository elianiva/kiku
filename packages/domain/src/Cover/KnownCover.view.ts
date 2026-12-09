import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { coverUrl } from '../Library/Track.ts'
import { ReleaseCover } from './ReleaseCover.aggregate.ts'

const Covers = Schema.Struct({
  ownerUrl: Schema.NullOr(Schema.String),
  foundUrl: Schema.NullOr(Schema.String),
  releaseMbid: Schema.NullOr(Schema.String),
})

/**
 * A release's covers, for a track that is not in the library yet, such as the
 * one playing now. The library's own reads get the same answer from D1.
 */
export class KnownCover extends Domain.View('KnownCover', {
  from: [ReleaseCover],
  key: ReleaseCover,
  version: 1,
  state: Covers,
  initial: { ownerUrl: null, foundUrl: null, releaseMbid: null },
  evolve: {
    CoverSet: (s, e) => ({ ...s, ownerUrl: e.url }),
    CoverLookedUp: (s, e) => ({ ...s, foundUrl: e.url }),
    ReleaseSet: (s, e) => ({ ...s, releaseMbid: e.releaseMbid }),
  },
}) {}

/** The owner's cover wins over one Kiku found, which wins over the owner's release MBID. */
export const knownCoverOf = (state: typeof Covers.Type | null) =>
  state === null ? null : coverUrl(state.ownerUrl ?? state.foundUrl, state.releaseMbid)
