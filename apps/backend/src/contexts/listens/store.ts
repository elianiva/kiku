import { Context, type Effect, type Option } from 'effect'

/** A track as a scrobbler described it, with the MusicBrainz IDs pulled out. */
export type Track = Readonly<{
  artistName: string
  trackName: string
  releaseName: string | null
  recordingMbid: string | null
  releaseMbid: string | null
  artistMbids: ReadonlyArray<string>
  /** The client's `additional_info`, kept as it was sent. */
  additionalInfo: Readonly<Record<string, unknown>>
}>

/** Times are Unix seconds. */
export type NewListen = Readonly<{ listenedAt: number; track: Track }>

/** The owner's cover for the listen's release, else one Kiku found by searching, if any. */
type WithCover = Readonly<{ customCover: string | null }>

export type Listen = NewListen &
  WithCover &
  Readonly<{
    insertedAt: number
    /** Stable ID for the artist, track, and release text, like ListenBrainz's MessyBrainz ID. */
    recordingMsid: string
  }>

export type Playing = WithCover & Readonly<{ track: Track }>

/** The owner's cover for one release. `url: null` removes it. */
export type Cover = Readonly<{ artistName: string; releaseName: string; url: string | null }>

export type Release = Readonly<{ artistName: string; releaseName: string }>

/** A finished search. `url: null` means it found nothing. */
export type Lookup = Release & Readonly<{ url: string | null }>

export type ReleaseListens = Readonly<{
  artistName: string
  releaseName: string
  listenCount: number
}>

/** `after` and `before` are exclusive. Results are newest first. */
export type ListenQuery = Readonly<{ after?: number; before?: number; count: number }>

/** Both ends are inclusive Unix seconds. */
export type Window = Readonly<{ from: number; to: number }>

export type Page = Readonly<{ count: number; offset: number }>

/** One page of a ranking, and how many entries the whole ranking has. */
export type Ranked<A> = Readonly<{ total: number; items: ReadonlyArray<A> }>

export type ArtistCount = Readonly<{
  artistName: string
  artistMbids: ReadonlyArray<string>
  listenCount: number
}>

export type ReleaseCount = ArtistCount &
  WithCover &
  Readonly<{ releaseName: string; releaseMbid: string | null }>

export type RecordingCount = ArtistCount &
  WithCover &
  Readonly<{
    trackName: string
    recordingMbid: string | null
    releaseName: string | null
    releaseMbid: string | null
  }>

/** Listens on one UTC day. `day` is the Unix second the day starts at. */
export type DayCount = Readonly<{ day: number; listenCount: number }>

export type ListenSummary = Readonly<{
  count: number
  latest: number | null
  oldest: number | null
}>

/**
 * Storage for the owner's listens. A listen with the same time, artist, and
 * track as a stored one is dropped, so clients can retry safely. Storage
 * failures are defects: callers cannot recover from them.
 */
export class ListenStore extends Context.Service<
  ListenStore,
  Readonly<{
    add: (listens: ReadonlyArray<NewListen>, insertedAt: number) => Effect.Effect<void>
    list: (query: ListenQuery) => Effect.Effect<ReadonlyArray<Listen>>
    summary: Effect.Effect<ListenSummary>
    setPlayingNow: (track: Track, expiresAt: number) => Effect.Effect<void>
    /** The track playing at `now`, unless it expired. */
    playingNow: (now: number) => Effect.Effect<Option.Option<Playing>>
    topArtists: (window: Window, page: Page) => Effect.Effect<Ranked<ArtistCount>>
    topReleases: (window: Window, page: Page) => Effect.Effect<Ranked<ReleaseCount>>
    topRecordings: (window: Window, page: Page) => Effect.Effect<Ranked<RecordingCount>>
    /** Days without listens are left out. Oldest first. */
    dailyCounts: (window: Window) => Effect.Effect<ReadonlyArray<DayCount>>
    /** Applies the updates in order, so a later update for a release wins. */
    setCovers: (covers: ReadonlyArray<Cover>) => Effect.Effect<void>
    /** Releases with neither a release MBID nor a cover, most played first. */
    releasesWithoutCover: (page: Page) => Effect.Effect<Ranked<ReleaseListens>>
    /**
     * Releases to search for, most played first: no release MBID, no cover,
     * and no search yet, or only a search before `retryBefore` that found nothing.
     */
    releasesToLookUp: (limit: number, retryBefore: number) => Effect.Effect<ReadonlyArray<Release>>
    saveLookups: (lookups: ReadonlyArray<Lookup>, at: number) => Effect.Effect<void>
  }>
>()('kiku/backend/ListenStore') {}
