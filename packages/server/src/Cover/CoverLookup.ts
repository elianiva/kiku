import { system } from '@kiku/domain/Actor'
import { releaseIdOf } from '@kiku/domain/Cover/ReleaseCover.id'
import { LibraryStore } from '@kiku/domain/Library/LibraryStore'
import { ScrobblerApi } from '@kiku/domain/ScrobblerApi.api'
import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import { actingAs } from '../Sessions.ts'
import { CoverSearch } from './CoverSearch.ts'

/** A search that found nothing is tried again after this long. */
const RETRY_AFTER_SECONDS = 30 * 24 * 60 * 60

/** Releases one run searches, so ten-minute runs stay under 20 store requests a minute. */
export const COVER_LOOKUP_BATCH = 5

/**
 * Searches music stores for the most played releases that have no release
 * MBID and no cover, and records what each search found as Kiku itself. A
 * failed search records nothing, so the next run tries it again.
 */
export const lookUpCovers = Effect.fn('CoverLookup.run')(function* (limit: number) {
  const store = yield* LibraryStore
  const search = yield* CoverSearch
  const kiku = yield* ScrobblerApi.clientInProcess.pipe(
    Effect.provide(actingAs(system('CoverSearch'))),
  )
  const now = Math.floor((yield* Clock.currentTimeMillis) / 1000)
  const releases = yield* store.releasesToLookUp(limit, now - RETRY_AFTER_SECONDS)
  // One at a time: the stores allow about 20 requests a minute.
  const found = yield* Effect.forEach(releases, (release) =>
    search.find(release).pipe(
      Effect.flatMap((url) =>
        kiku
          .RecordCoverLookup({
            release: releaseIdOf(release),
            ...release,
            url: Option.getOrNull(url),
          })
          .pipe(Effect.as(Option.some(Option.isSome(url)))),
      ),
      Effect.catch((error) =>
        Effect.logWarning('Cover search failed', error).pipe(Effect.as(Option.none<boolean>())),
      ),
    ),
  )
  const done = found.flatMap((result) => (Option.isSome(result) ? [result.value] : []))
  return { lookedUp: done.length, found: done.filter(Boolean).length }
}, Effect.scoped)
