import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { CoverLookedUp, RecordCoverLookup } from './RecordCoverLookup.command.ts'
import { ReleaseId } from './ReleaseCover.id.ts'
import { CoverSet, SetCover } from './SetCover.command.ts'
import { ReleaseSet, SetRelease } from './SetRelease.command.ts'

/**
 * One release: the owner's cover, what Kiku's search found, and the owner's
 * release MBID and album page. The owner's cover always wins, so a search
 * never records over it.
 */
export class ReleaseCover extends Domain.Aggregate('ReleaseCover', {
  id: ReleaseId,
  state: Schema.Struct({
    ownerUrl: Schema.NullOr(Schema.String),
    foundUrl: Schema.NullOr(Schema.String),
    releaseMbid: Schema.NullOr(Schema.String),
    pageUrl: Schema.NullOr(Schema.String),
  }),
  initial: { ownerUrl: null, foundUrl: null, releaseMbid: null, pageUrl: null },
  commands: [SetCover, RecordCoverLookup, SetRelease],
  keyOf: (command) => command.release,
  decide: {
    SetCover: Effect.fn(function* (cover, cmd) {
      if ((yield* CurrentActor)._tag !== 'Scrobbler') return yield* new NotPermitted()
      if (cover.ownerUrl === cmd.url) return []
      return [
        new CoverSet({ artistName: cmd.artistName, releaseName: cmd.releaseName, url: cmd.url }),
      ]
    }),
    RecordCoverLookup: Effect.fn(function* (cover, cmd) {
      if ((yield* CurrentActor)._tag !== 'System') return yield* new NotPermitted()
      if (cover.ownerUrl !== null) return []
      return [
        new CoverLookedUp({
          artistName: cmd.artistName,
          releaseName: cmd.releaseName,
          url: cmd.url,
        }),
      ]
    }),
    SetRelease: Effect.fn(function* (release, cmd) {
      if ((yield* CurrentActor)._tag !== 'Scrobbler') return yield* new NotPermitted()
      const releaseMbid =
        cmd.releaseMbid === undefined
          ? release.releaseMbid
          : (cmd.releaseMbid?.toLowerCase() ?? null)
      const pageUrl = cmd.pageUrl === undefined ? release.pageUrl : cmd.pageUrl
      if (releaseMbid === release.releaseMbid && pageUrl === release.pageUrl) return []
      return [
        new ReleaseSet({
          artistName: cmd.artistName,
          releaseName: cmd.releaseName,
          releaseMbid,
          pageUrl,
        }),
      ]
    }),
  },
  evolve: {
    CoverSet: (s, e) => ({ ...s, ownerUrl: e.url }),
    CoverLookedUp: (s, e) => ({ ...s, foundUrl: e.url }),
    ReleaseSet: (s, e) => ({ ...s, releaseMbid: e.releaseMbid, pageUrl: e.pageUrl }),
  },
}) {}
