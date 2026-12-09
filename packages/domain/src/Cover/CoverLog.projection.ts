import * as Domain from '@alchemy.run/domain'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import { LibraryStore } from '../Library/LibraryStore.ts'
import { CoverLookedUp } from './RecordCoverLookup.command.ts'
import { ReleaseCover } from './ReleaseCover.aggregate.ts'
import { CoverSet } from './SetCover.command.ts'
import { ReleaseSet } from './SetRelease.command.ts'

/** The owner's covers and releases, and the search results, in the library next to the listens. */
export class CoverLog extends Domain.Projection('CoverLog', {
  from: [ReleaseCover],
  key: ReleaseCover,
  on: [CoverSet, CoverLookedUp, ReleaseSet],
}) {}

/** Applied in order, so a later cover for a release wins. */
export const CoverLogLive = CoverLog.toLayer(
  Effect.gen(function* () {
    const store = yield* LibraryStore
    return Effect.fn(function* (batch) {
      yield* Effect.forEach(batch, ({ event, envelope }) => {
        const release = { artistName: event.artistName, releaseName: event.releaseName }
        switch (event._tag) {
          case 'CoverSet':
            return store.setCover({ ...release, url: event.url })
          case 'ReleaseSet':
            return store.setRelease({
              ...release,
              releaseMbid: event.releaseMbid,
              pageUrl: event.pageUrl,
            })
          case 'CoverLookedUp':
            return store.saveLookup({
              ...release,
              url: event.url,
              at: Math.floor(DateTime.toEpochMillis(envelope.at) / 1000),
            })
        }
      })
    })
  }),
  { batch: { size: 50, wait: '1 second' } },
)
