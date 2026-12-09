import type { RuntimeContext } from 'alchemy'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Schema from 'effect/Schema'
import type { Window } from './Range.ts'
import { listenKey, recordingMsidOf, Track, type Listen } from './Track.ts'
import { trackIdOf } from './TrackRelease.id.ts'

/** A release, named by its artist and title as scrobblers send them. */
export const Release = Schema.Struct({ artistName: Schema.String, releaseName: Schema.String })
export type Release = typeof Release.Type

/** A listen as the library keeps it. `knownCover` is the owner's cover, else a found one. */
export const StoredListen = Schema.Struct({
  listenedAt: Schema.Int,
  insertedAt: Schema.Int,
  /** Stable ID for the artist, track, and release text. See `recordingMsidOf`. */
  recordingMsid: Schema.String,
  track: Track,
  knownCover: Schema.NullOr(Schema.String),
})
export type StoredListen = typeof StoredListen.Type

export const ListenSummary = Schema.Struct({
  count: Schema.Int,
  latest: Schema.NullOr(Schema.Int),
  oldest: Schema.NullOr(Schema.Int),
})
export type ListenSummary = typeof ListenSummary.Type

const artistFields = {
  artistName: Schema.String,
  artistMbids: Schema.Array(Schema.String),
  listenCount: Schema.Int,
}

export const ArtistCount = Schema.Struct(artistFields)
export type ArtistCount = typeof ArtistCount.Type

export const ReleaseCount = Schema.Struct({
  ...artistFields,
  releaseName: Schema.String,
  releaseMbid: Schema.NullOr(Schema.String),
  knownCover: Schema.NullOr(Schema.String),
  /** The owner's album page for the release. */
  pageUrl: Schema.NullOr(Schema.String),
})
export type ReleaseCount = typeof ReleaseCount.Type

export const RecordingCount = Schema.Struct({
  ...artistFields,
  trackName: Schema.String,
  recordingMbid: Schema.NullOr(Schema.String),
  releaseName: Schema.NullOr(Schema.String),
  releaseMbid: Schema.NullOr(Schema.String),
  knownCover: Schema.NullOr(Schema.String),
})
export type RecordingCount = typeof RecordingCount.Type

export const ReleaseListens = Schema.Struct({ ...Release.fields, listenCount: Schema.Int })
export type ReleaseListens = typeof ReleaseListens.Type

/** One page of a ranking, and how many entries the whole ranking has. */
export const Ranked = <S extends Schema.Top>(item: S) =>
  Schema.Struct({ total: Schema.Int, items: Schema.Array(item) })
export type Ranked<A> = Readonly<{ total: number; items: ReadonlyArray<A> }>

/** Listens on one UTC day. `day` is the Unix second the day starts at. */
export type DayCount = Readonly<{ day: number; listenCount: number }>

/** `after` and `before` are exclusive. Results are newest first. */
export type ListenQuery = Readonly<{ after?: number; before?: number; count: number }>

export type Page = Readonly<{ count: number; offset: number }>

/** The owner's cover for one release. `url: null` removes it. */
export type Cover = Release & Readonly<{ url: string | null }>

/** The owner's release MBID and album page for one release. Both `null` removes the entry. */
export type ReleaseInfo = Release & Readonly<{ releaseMbid: string | null; pageUrl: string | null }>

/** The owner's release for one track. `releaseName: null` removes it. */
export type TrackReleaseInfo = Readonly<{
  artistName: string
  trackName: string
  releaseName: string | null
}>

/** A finished search for a release's cover. `url: null` means it found nothing. */
export type Lookup = Release & Readonly<{ url: string | null; at: number }>

type Op<A> = Effect.Effect<A, never, RuntimeContext>

/**
 * Where the library lives outside the model. The owner's release MBID wins
 * over the one in the listens on every read, and a listen without a release
 * name reads as on the owner's release for its track, while the listens keep
 * what the scrobbler sent. The `ListenLog`, `CoverLog`, and `TrackReleaseLog`
 * projections write through this port, and the queries read through it, so a
 * story runs both against memory and the server against D1. Writes are
 * idempotent: a projection that runs again changes nothing. Every method needs
 * the platform's `RuntimeContext`, which reaches a D1 binding.
 *
 * @effect-expect-leaking RuntimeContext
 */
export class LibraryStore extends Context.Service<
  LibraryStore,
  {
    readonly addListens: (
      listens: ReadonlyArray<Readonly<{ listen: Listen; insertedAt: number }>>,
    ) => Op<void>
    readonly setCover: (cover: Cover) => Op<void>
    readonly setRelease: (release: ReleaseInfo) => Op<void>
    readonly setTrackRelease: (track: TrackReleaseInfo) => Op<void>
    readonly saveLookup: (lookup: Lookup) => Op<void>
    readonly listens: (query: ListenQuery) => Op<ReadonlyArray<StoredListen>>
    readonly summary: Op<ListenSummary>
    readonly topArtists: (window: Window, page: Page) => Op<Ranked<ArtistCount>>
    readonly topReleases: (window: Window, page: Page) => Op<Ranked<ReleaseCount>>
    readonly topRecordings: (window: Window, page: Page) => Op<Ranked<RecordingCount>>
    /** Days without listens are left out. Oldest first. */
    readonly dailyCounts: (window: Window) => Op<ReadonlyArray<DayCount>>
    /** Releases with neither a release MBID nor a known cover, most played first. */
    readonly releasesWithoutCover: (page: Page) => Op<Ranked<ReleaseListens>>
    /**
     * Releases to search for, most played first: no release MBID, no cover,
     * and no search yet, or only a search before `retryBefore` that found nothing.
     */
    readonly releasesToLookUp: (limit: number, retryBefore: number) => Op<ReadonlyArray<Release>>
  }
>()('Kiku/LibraryStore') {}

const releaseId = (release: Release) => `${release.artistName}\u0000${release.releaseName}`
const hasRelease = (name: string | null): name is string => name !== null && name !== ''
/** SQLite orders text by code unit, which `<` matches. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
/** SQL `MAX` over text, ignoring nulls. */
const maxOf = (values: ReadonlyArray<string | null>) =>
  values.reduce<string | null>(
    (max, v) => (v !== null && (max === null || v > max) ? v : max),
    null,
  )
/** Keeps a known ID over an empty list when only some listens carry one. */
const knownMbids = (lists: ReadonlyArray<ReadonlyArray<string>>) => {
  const json = maxOf(lists.map((list) => (list.length === 0 ? null : JSON.stringify(list))))
  return json === null ? [] : (JSON.parse(json) as Array<string>)
}

/** The library in memory, for stories and tests. It answers as the D1 store does. */
const memoryLibrary = () => {
  const listens = new Map<string, StoredListen>()
  const covers = new Map<string, string>()
  const lookups = new Map<string, Lookup>()
  const infos = new Map<string, ReleaseInfo>()
  const trackReleases = new Map<string, string>()

  /** Every listen, a listen without a release name on the owner's release for its track. */
  const stored = () =>
    [...listens.values()].map((l) => {
      const owned = trackReleases.get(trackIdOf(l.track))
      return hasRelease(l.track.releaseName) || owned === undefined
        ? l
        : { ...l, track: { ...l.track, releaseName: owned } }
    })

  const knownCover = (release: Release) =>
    covers.get(releaseId(release)) ?? lookups.get(releaseId(release))?.url ?? null
  /** The owner's release MBID, else the greatest one the listens carry. */
  const mbidOf = (release: Release | null, group: ReadonlyArray<StoredListen>) =>
    (release === null ? undefined : infos.get(releaseId(release))?.releaseMbid) ??
    maxOf(group.map((l) => l.track.releaseMbid))
  const inWindow = (window: Window) =>
    stored().filter((l) => l.listenedAt >= window.from && l.listenedAt <= window.to)
  const groups = <K extends string>(
    items: ReadonlyArray<StoredListen>,
    key: (l: StoredListen) => K,
  ) => {
    const grouped = new Map<K, Array<StoredListen>>()
    for (const item of items) grouped.set(key(item), [...(grouped.get(key(item)) ?? []), item])
    return [...grouped.values()]
  }
  const page = <A>(items: ReadonlyArray<A>, { count, offset }: Page): Ranked<A> => ({
    total: items.length,
    items: items.slice(offset, offset + count),
  })
  const newestFirst = (a: StoredListen, b: StoredListen) =>
    b.listenedAt - a.listenedAt ||
    compare(b.track.artistName, a.track.artistName) ||
    compare(b.track.trackName, a.track.trackName)
  /** Releases by listens, most played first, with their listens. */
  const releases = (items: ReadonlyArray<StoredListen>) =>
    groups(
      items.filter((l) => hasRelease(l.track.releaseName)),
      (l) => releaseId({ artistName: l.track.artistName, releaseName: l.track.releaseName ?? '' }),
    )
      .map((group) => ({
        release: {
          artistName: group[0]!.track.artistName,
          releaseName: group[0]!.track.releaseName ?? '',
        },
        group,
      }))
      .sort(
        (a, b) =>
          b.group.length - a.group.length ||
          compare(a.release.releaseName, b.release.releaseName) ||
          compare(a.release.artistName, b.release.artistName),
      )
  const withoutCover = () =>
    releases(stored()).filter(
      ({ release, group }) => mbidOf(release, group) === null && knownCover(release) === null,
    )

  return Layer.succeed(LibraryStore, {
    addListens: (rows) =>
      Effect.forEach(rows, ({ listen, insertedAt }) =>
        Effect.map(recordingMsidOf(listen.track), (recordingMsid) => {
          const key = listenKey(listen)
          if (listens.has(key)) return
          listens.set(key, { ...listen, insertedAt, recordingMsid, knownCover: null })
        }),
      ).pipe(Effect.asVoid),
    setCover: (cover) =>
      Effect.sync(() => {
        if (cover.url === null) covers.delete(releaseId(cover))
        else covers.set(releaseId(cover), cover.url)
      }),
    setRelease: (info) =>
      Effect.sync(() => {
        if (info.releaseMbid === null && info.pageUrl === null) infos.delete(releaseId(info))
        else infos.set(releaseId(info), info)
      }),
    setTrackRelease: (info) =>
      Effect.sync(() => {
        if (info.releaseName === null) trackReleases.delete(trackIdOf(info))
        else trackReleases.set(trackIdOf(info), info.releaseName)
      }),
    saveLookup: (lookup) => Effect.sync(() => void lookups.set(releaseId(lookup), lookup)),
    listens: ({ after, before, count }) =>
      Effect.sync(() => {
        const all = stored().sort(newestFirst)
        const chosen =
          after !== undefined
            ? all.filter((l) => l.listenedAt > after).slice(-count)
            : all.filter((l) => l.listenedAt < (before ?? Number.MAX_SAFE_INTEGER)).slice(0, count)
        return chosen.map((l) => {
          const release =
            l.track.releaseName === null
              ? null
              : { artistName: l.track.artistName, releaseName: l.track.releaseName }
          return {
            ...l,
            track: { ...l.track, releaseMbid: mbidOf(release, [l]) },
            knownCover: release === null ? null : knownCover(release),
          }
        })
      }),
    summary: Effect.sync(() => {
      const times = [...listens.values()].map((l) => l.listenedAt)
      return {
        count: times.length,
        latest: times.length === 0 ? null : Math.max(...times),
        oldest: times.length === 0 ? null : Math.min(...times),
      }
    }),
    topArtists: (window, p) =>
      Effect.sync(() =>
        page(
          groups(inWindow(window), (l) => l.track.artistName)
            .map((group) => ({
              artistName: group[0]!.track.artistName,
              artistMbids: knownMbids(group.map((l) => l.track.artistMbids)),
              listenCount: group.length,
            }))
            .sort((a, b) => b.listenCount - a.listenCount || compare(a.artistName, b.artistName)),
          p,
        ),
      ),
    topReleases: (window, p) =>
      Effect.sync(() =>
        page(
          releases(inWindow(window)).map(({ release, group }) => ({
            ...release,
            releaseMbid: mbidOf(release, group),
            artistMbids: knownMbids(group.map((l) => l.track.artistMbids)),
            listenCount: group.length,
            knownCover: knownCover(release),
            pageUrl: infos.get(releaseId(release))?.pageUrl ?? null,
          })),
          p,
        ),
      ),
    topRecordings: (window, p) =>
      Effect.sync(() =>
        page(
          groups(inWindow(window), (l) => `${l.track.trackName}\u0000${l.track.artistName}`)
            .map((group) => {
              const releaseName = maxOf(group.map((l) => l.track.releaseName))
              const artistName = group[0]!.track.artistName
              const release = releaseName === null ? null : { artistName, releaseName }
              return {
                trackName: group[0]!.track.trackName,
                recordingMbid: maxOf(group.map((l) => l.track.recordingMbid)),
                releaseName,
                releaseMbid: mbidOf(release, group),
                artistName,
                artistMbids: knownMbids(group.map((l) => l.track.artistMbids)),
                listenCount: group.length,
                knownCover: release === null ? null : knownCover(release),
              }
            })
            .sort(
              (a, b) =>
                b.listenCount - a.listenCount ||
                compare(a.trackName, b.trackName) ||
                compare(a.artistName, b.artistName),
            ),
          p,
        ),
      ),
    dailyCounts: (window) =>
      Effect.sync(() =>
        groups(inWindow(window), (l) => String(Math.floor(l.listenedAt / 86400) * 86400))
          .map((group) => ({
            day: Math.floor(group[0]!.listenedAt / 86400) * 86400,
            listenCount: group.length,
          }))
          .sort((a, b) => a.day - b.day),
      ),
    releasesWithoutCover: (p) =>
      Effect.sync(() =>
        page(
          withoutCover().map(({ release, group }) => ({ ...release, listenCount: group.length })),
          p,
        ),
      ),
    releasesToLookUp: (limit, retryBefore) =>
      Effect.sync(() =>
        withoutCover()
          .filter(({ release }) => {
            const lookup = lookups.get(releaseId(release))
            return lookup === undefined || (lookup.url === null && lookup.at < retryBefore)
          })
          .slice(0, limit)
          .map(({ release }) => release),
      ),
  })
}

/** A fresh library in memory each time it is built. */
export const MemoryLibraryStore = Layer.suspend(memoryLibrary)
