import * as Schema from 'effect/Schema'
import type { Release } from '../Library/LibraryStore.ts'

/** One release, named by its artist and title: the JSON of `[artist, title]`. */
export const ReleaseId = Schema.String.pipe(Schema.brand('ReleaseId'))
export type ReleaseId = typeof ReleaseId.Type

export const releaseIdOf = (release: Release): ReleaseId =>
  ReleaseId.make(JSON.stringify([release.artistName, release.releaseName]))

/** A cover URL must be absolute. Kiku does not check its scheme. */
export const CoverUrl = Schema.String.check(
  Schema.makeFilter((url: string) => URL.canParse(url) || 'Expected an absolute URL'),
)
