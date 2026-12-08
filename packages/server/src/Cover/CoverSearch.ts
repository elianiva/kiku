import type { Release } from '@kiku/domain/Library/LibraryStore'
import * as Context from 'effect/Context'
import type * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

/** A search source could not answer. The release is searched again on the next run. */
export class CoverSearchError extends Schema.TaggedError<
  CoverSearchError,
  { readonly brand: unique symbol }
>()('CoverSearchError', { source: Schema.String, message: Schema.String }) {}

/** One album a music store returned for a search. */
export type Candidate = Readonly<{ artistName: string; releaseName: string; url: string }>

/**
 * Searches music stores for a release by its artist and title, and returns
 * the cover of the first candidate that `pickCover` accepts.
 */
export class CoverSearch extends Context.Service<
  CoverSearch,
  Readonly<{
    find: (release: Release) => Effect.Effect<Option.Option<string>, CoverSearchError>
  }>
>()('Kiku/CoverSearch') {}

/** Width, case, spaces, and punctuation do not count: `Vol. 2` and `vol.2` are the same. */
const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+-\s+(single|ep)$/, '')
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Short titles such as `15` must match exactly; longer ones may sit inside a longer title. */
const MIN_CONTAINED = 4

/** The names in a credit such as `Houshou Marine & Hoshimachi Suisei`. */
const artistsIn = (credit: string) =>
  new Set(
    [credit, ...credit.split(/\s*(?:,|&|、|\/|×|\sx\s|\sfeat\.?\s|\sft\.?\s|\sand\s)\s*/i)]
      .map(normalize)
      .filter((name) => name !== ''),
  )

/** Whole names only: `*LUNA` is not `Luna Electra`. */
const sameArtist = (wanted: string, found: string) => {
  const names = artistsIn(found)
  return [...artistsIn(wanted)].some((name) => names.has(name))
}

const sameTitle = (wanted: string, found: string) =>
  wanted === found || (wanted.length >= MIN_CONTAINED && found.includes(wanted))

/**
 * A candidate counts only when both the artist and the title match. An exact
 * title beats a title that only contains the wanted one, such as a store
 * that prefixes the unit name to a soundtrack album.
 */
export const pickCover = (release: Release, candidates: ReadonlyArray<Candidate>) => {
  const title = normalize(release.releaseName)
  const matching = candidates.filter(
    (candidate) =>
      sameArtist(release.artistName, candidate.artistName) &&
      sameTitle(title, normalize(candidate.releaseName)),
  )
  const best =
    matching.find((candidate) => normalize(candidate.releaseName) === title) ?? matching[0]
  return Option.fromNullishOr(best?.url)
}
