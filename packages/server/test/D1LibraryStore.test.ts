import { LibraryStore, MemoryLibraryStore } from '@kiku/domain/Library/LibraryStore'
import type { Listen, Track } from '@kiku/domain/Library/Track'
import { expect, it } from '@effect/vitest'
import { RuntimeContext } from 'alchemy/RuntimeContext'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { libraryOn } from '../src/Library/D1LibraryStore.ts'
import { sqliteQueryDatabase } from './sqliteD1.ts'

const D1Store = Layer.suspend(() => Layer.succeed(LibraryStore, libraryOn(sqliteQueryDatabase())))
const onD1 = <A, E>(effect: Effect.Effect<A, E, LibraryStore | RuntimeContext>) =>
  effect.pipe(Effect.provide(Layer.merge(D1Store, RuntimeContext.phantom)))

const track = (artistName: string, trackName: string, more: Partial<Track> = {}): Track => ({
  artistName,
  trackName,
  releaseName: null,
  recordingMbid: null,
  releaseMbid: null,
  artistMbids: [],
  additionalInfo: {},
  ...more,
})

const at = (listenedAt: number, value: Track, insertedAt = 1) => ({
  listen: { listenedAt, track: value } satisfies Listen,
  insertedAt,
})

it.effect('a listen written twice is stored once, so a projection can run again', () =>
  onD1(
    Effect.gen(function* () {
      const store = yield* LibraryStore
      const listen = at(100, track('Yorushika', 'Itte'))
      yield* store.addListens([listen])
      yield* store.addListens([listen, at(101, track('Yorushika', 'Itte'))])
      expect(yield* store.summary).toEqual({ count: 2, latest: 101, oldest: 100 })
    }),
  ),
)

it.effect('one batch of 1000 listens stays inside the D1 parameter limit', () =>
  onD1(
    Effect.gen(function* () {
      const store = yield* LibraryStore
      yield* store.addListens(
        Array.from({ length: 1000 }, (_, i) => at(i, track(`Artist ${i % 7}`, `Track ${i}`))),
      )
      expect((yield* store.summary).count).toBe(1000)
    }),
  ),
)

it.effect('a track is kept once: its first text wins and later listens fill in its IDs', () => {
  const recording = '5b11f4ce-a62d-471e-81fc-a69a8278c7da'
  const reads = Effect.gen(function* () {
    const store = yield* LibraryStore
    yield* store.addListens([
      at(10, track('Yorushika', 'Itte', { releaseName: 'Elma' })),
      // The same track in other case, with the IDs the first listen lacked.
      at(20, track('YORUSHIKA', 'itte', { releaseName: 'elma', recordingMbid: recording })),
      at(30, track('Yorushika', 'Itte', { releaseName: 'Elma', artistMbids: ['y-1'] })),
      // A known ID is kept over a later one.
      at(40, track('Yorushika', 'Itte', { releaseName: 'Elma', recordingMbid: 'other' })),
      // Another release is another track.
      at(50, track('Yorushika', 'Itte', { releaseName: 'Single' })),
    ])
    return {
      listens: (yield* store.listens({ count: 10 })).map((l) => [
        l.listenedAt,
        l.track.artistName,
        l.track.trackName,
        l.track.releaseName,
        l.track.recordingMbid,
        l.track.artistMbids,
      ]),
      recordings: (yield* store.topRecordings({ from: 0, to: 100 }, { count: 10, offset: 0 }))
        .items,
    }
  })
  return Effect.gen(function* () {
    const fromD1 = yield* onD1(reads)
    expect(fromD1).toEqual(
      yield* reads.pipe(Effect.provide(Layer.merge(MemoryLibraryStore, RuntimeContext.phantom))),
    )
    const elma = ['Yorushika', 'Itte', 'Elma', recording, ['y-1']]
    expect(fromD1.listens).toEqual([
      [50, 'Yorushika', 'Itte', 'Single', null, []],
      [40, ...elma],
      [30, ...elma],
      [20, ...elma],
      [10, ...elma],
    ])
    expect(fromD1.recordings.map((r) => [r.trackName, r.listenCount])).toEqual([['Itte', 5]])
  })
})

/** Every read the queries make, over the same library. */
const everyRead = Effect.gen(function* () {
  const store = yield* LibraryStore
  const all = { from: 0, to: 200_000 }
  const page = { count: 3, offset: 1 }
  return {
    newest: yield* store.listens({ count: 4 }),
    before: yield* store.listens({ before: 14, count: 2 }),
    after: yield* store.listens({ after: 11, count: 2 }),
    summary: yield* store.summary,
    artists: yield* store.topArtists(all, page),
    releases: yield* store.topReleases(all, { count: 10, offset: 0 }),
    recordings: yield* store.topRecordings({ from: 11, to: 16 }, page),
    days: yield* store.dailyCounts(all),
    missing: yield* store.releasesWithoutCover({ count: 10, offset: 0 }),
    toLookUp: yield* store.releasesToLookUp(10, 500),
    owned: [
      yield* store.ownedTrack({ artistName: 'E', trackName: 'v' }),
      yield* store.ownedTrack({ artistName: 'D', trackName: 'w' }),
      yield* store.ownedTrack({ artistName: 'B', trackName: 'x' }),
    ],
  }
})

const OWN_MBID = '7a2b3c4d-1111-4222-8333-944455556666'

const library = Effect.gen(function* () {
  const store = yield* LibraryStore
  const mbid = '0e1c9f5a-5a3d-4b4b-9b7e-3c2d1a0f9e8d'
  yield* store.addListens([
    at(10, track('A', 'x', { releaseName: 'One', artistMbids: ['a-1'] })),
    at(11, track('A', 'y', { releaseName: 'One' })),
    at(12, track('B', 'x', { releaseName: 'Two', releaseMbid: mbid })),
    at(13, track('C', 'z', { releaseName: 'Three' })),
    at(14, track('C', 'z', { releaseName: 'Three' })),
    at(15, track('D', 'w', { releaseName: 'Four' })),
    at(86_400 + 16, track('E', 'v', { releaseName: 'Five' }), 2),
    at(86_400 + 17, track('E', 'v')),
  ])
  // A listen without a release reads as on the owner's release for its track;
  // a listen with one keeps it.
  yield* store.setTrackRelease({ artistName: 'E', trackName: 'v', releaseName: 'Five' })
  yield* store.setTrackRelease({ artistName: 'A', trackName: 'x', releaseName: 'Other' })
  yield* store.setTrackRelease({ artistName: 'B', trackName: 'x', releaseName: 'Gone' })
  yield* store.setTrackRelease({ artistName: 'B', trackName: 'x', releaseName: null })
  yield* store.setCover({ artistName: 'C', releaseName: 'Three', url: 'https://me.test/c.png' })
  // The owner's cover for a track wins over the covers of its release.
  yield* store.setTrackCover({ artistName: 'D', trackName: 'w', url: 'https://me.test/w.png' })
  yield* store.setTrackCover({ artistName: 'E', trackName: 'v', url: 'https://me.test/v.png' })
  yield* store.setTrackCover({ artistName: 'E', trackName: 'v', url: null })
  yield* store.saveLookup({
    artistName: 'C',
    releaseName: 'Three',
    url: 'https://store.test/c.png',
    at: 1,
  })
  yield* store.saveLookup({
    artistName: 'D',
    releaseName: 'Four',
    url: 'https://store.test/d.png',
    at: 1,
  })
  // An old miss is due again; a recent one is not.
  yield* store.saveLookup({ artistName: 'A', releaseName: 'One', url: null, at: 100 })
  yield* store.saveLookup({ artistName: 'E', releaseName: 'Five', url: null, at: 900 })
  // The owner's MBID wins over the listens' own, and takes a release off the missing list.
  yield* store.setRelease({
    artistName: 'B',
    releaseName: 'Two',
    releaseMbid: OWN_MBID,
    pageUrl: null,
  })
  yield* store.setRelease({
    artistName: 'C',
    releaseName: 'Three',
    releaseMbid: OWN_MBID,
    pageUrl: 'https://me.test/three',
  })
  yield* store.setRelease({
    artistName: 'E',
    releaseName: 'Five',
    releaseMbid: OWN_MBID,
    pageUrl: null,
  })
  yield* store.setRelease({
    artistName: 'D',
    releaseName: 'Four',
    releaseMbid: OWN_MBID,
    pageUrl: null,
  })
  yield* store.setRelease({
    artistName: 'D',
    releaseName: 'Four',
    releaseMbid: null,
    pageUrl: null,
  })
  return yield* everyRead
})

it.effect('D1 answers every read the way the stories assume', () =>
  Effect.gen(function* () {
    const fromD1 = yield* onD1(library)
    const fromMemory = yield* library.pipe(
      Effect.provide(Layer.merge(MemoryLibraryStore, RuntimeContext.phantom)),
    )
    expect(fromD1).toEqual(fromMemory)
    // Spot checks, so both cannot agree on a wrong answer.
    expect(fromD1.releases.items.map((r) => [r.releaseName, r.knownCover])).toEqual([
      ['Five', null],
      ['One', null],
      ['Three', 'https://me.test/c.png'],
      ['Four', 'https://store.test/d.png'],
      ['Two', null],
    ])
    expect(fromD1.releases.items.map((r) => [r.releaseName, r.releaseMbid, r.pageUrl])).toEqual([
      ['Five', OWN_MBID, null],
      ['One', null, null],
      ['Three', OWN_MBID, 'https://me.test/three'],
      ['Four', null, null],
      ['Two', OWN_MBID, null],
    ])
    expect(fromD1.recordings.items.find((r) => r.trackName === 'x')?.releaseMbid).toBe(OWN_MBID)
    expect(fromD1.releases.items.map((r) => r.listenCount)).toEqual([2, 2, 2, 1, 1])
    expect(
      fromD1.newest.map((l) => [l.track.releaseName, l.track.releaseMbid, l.knownCover]),
    ).toEqual([
      ['Five', OWN_MBID, null],
      ['Five', OWN_MBID, null],
      ['Four', null, 'https://me.test/w.png'],
      ['Three', OWN_MBID, 'https://me.test/c.png'],
    ])
    expect(fromD1.recordings.items.find((r) => r.trackName === 'w')?.knownCover).toBe(
      'https://me.test/w.png',
    )
    expect(fromD1.owned).toEqual([
      { releaseName: 'Five', coverUrl: null },
      { releaseName: null, coverUrl: 'https://me.test/w.png' },
      { releaseName: null, coverUrl: null },
    ])
    expect(fromD1.missing.items.map((r) => r.releaseName)).toEqual(['One'])
    expect(fromD1.toLookUp).toEqual([{ artistName: 'A', releaseName: 'One' }])
    expect(fromD1.after.map((l) => l.listenedAt)).toEqual([13, 12])
    expect(fromD1.days).toEqual([
      { day: 0, listenCount: 6 },
      { day: 86_400, listenCount: 2 },
    ])
  }),
)
