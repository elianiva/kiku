import * as Schema from 'effect/Schema'
import type { Release } from '../Library/LibraryStore.ts'
import { MBID } from '../Library/Track.ts'

/** One release, named by its artist and title: the JSON of `[artist, title]`. */
export const ReleaseId = Schema.String.pipe(Schema.brand('ReleaseId'))
export type ReleaseId = typeof ReleaseId.Type

export const releaseIdOf = (release: Release): ReleaseId =>
  ReleaseId.make(JSON.stringify([release.artistName, release.releaseName]))

/** A cover or album page URL must be absolute. Kiku does not check its scheme. */
export const AbsoluteUrl = Schema.String.check(
  Schema.makeFilter((url: string) => URL.canParse(url) || 'Expected an absolute URL'),
)

/** A MusicBrainz release ID. */
export const ReleaseMbid = Schema.String.check(
  Schema.makeFilter((mbid: string) => MBID.test(mbid) || 'Expected a MusicBrainz ID'),
)
