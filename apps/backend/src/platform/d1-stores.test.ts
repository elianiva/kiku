import { D1Client } from '@effect/sql-d1'
import { Effect, Layer, Option } from 'effect'
import { SqlClient } from 'effect/sql'
import { expect, test } from 'vitest'
import { ListenStore, type NewListen, type Track } from '../contexts/listens/store.ts'
import { TokenStore } from '../contexts/tokens/store.ts'
import { D1ListenStore } from './d1-listen-store.ts'
import { D1TokenStore } from './d1-token-store.ts'
import { sqliteD1 } from './sqlite-d1.ts'

const run = <A>(effect: Effect.Effect<A, never, ListenStore | TokenStore | SqlClient.SqlClient>) =>
  Effect.runPromise(
    Effect.provide(
      effect,
      Layer.mergeAll(D1ListenStore, D1TokenStore).pipe(
        Layer.provideMerge(D1Client.layer({ db: sqliteD1() })),
        Layer.orDie,
      ),
    ),
  )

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

const at = (listenedAt: number, value: Track): NewListen => ({ listenedAt, track: value })

test('a listen sent twice is stored once, so clients can retry', async () => {
  const summary = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      const listen = at(100, track('Yorushika', 'Itte'))
      yield* store.add([listen], 1)
      yield* store.add([listen, at(101, track('Yorushika', 'Itte'))], 2)
      return yield* store.summary
    }),
  )

  expect(summary).toEqual({ count: 2, latest: 101, oldest: 100 })
})

test('one import of 1000 listens stays inside the D1 parameter limit', async () => {
  const count = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      yield* store.add(
        Array.from({ length: 1000 }, (_, i) => at(i, track(`Artist ${i % 7}`, `Track ${i}`))),
        1,
      )
      return (yield* store.summary).count
    }),
  )

  expect(count).toBe(1000)
})

test('a listen keeps its text, MusicBrainz IDs, and additional info', async () => {
  const listens = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      yield* store.add(
        [
          at(
            50,
            track('ずっと真夜中でいいのに。', '秒針を噛む', {
              releaseName: '正しい偽りからの起床',
              recordingMbid: 'rec-1',
              releaseMbid: 'rel-1',
              artistMbids: ['art-1', 'art-2'],
              additionalInfo: { submission_client: 'Pano Scrobbler', duration_ms: 263000 },
            }),
          ),
        ],
        60,
      )
      return yield* store.list({ count: 10 })
    }),
  )

  expect(listens).toHaveLength(1)
  expect(listens[0]).toMatchObject({
    listenedAt: 50,
    insertedAt: 60,
    track: {
      artistName: 'ずっと真夜中でいいのに。',
      trackName: '秒針を噛む',
      releaseName: '正しい偽りからの起床',
      recordingMbid: 'rec-1',
      releaseMbid: 'rel-1',
      artistMbids: ['art-1', 'art-2'],
      additionalInfo: { submission_client: 'Pano Scrobbler', duration_ms: 263000 },
    },
  })
  expect(listens[0]?.recordingMsid).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  )
})

test('listens page newest first, and `after` returns the listens just after it', async () => {
  const pages = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      yield* store.add(
        [10, 20, 30, 40, 50].map((t) => at(t, track('A', `T${t}`))),
        1,
      )
      const times = (query: Parameters<typeof store.list>[0]) =>
        Effect.map(store.list(query), (listens) => listens.map((listen) => listen.listenedAt))
      return {
        latest: yield* times({ count: 2 }),
        before: yield* times({ before: 40, count: 2 }),
        after: yield* times({ after: 10, count: 2 }),
      }
    }),
  )

  expect(pages).toEqual({ latest: [50, 40], before: [30, 20], after: [30, 20] })
})

test('top artists count listens inside the window, page by offset, and report the total', async () => {
  const result = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      yield* store.add(
        [
          at(99, track('Outside', 'Before the window')),
          at(100, track('B', 'x')),
          at(101, track('A', 'x')),
          at(102, track('A', 'y', { artistMbids: ['mbid-a'] })),
          at(103, track('A', 'z')),
          at(104, track('C', 'x')),
          at(105, track('C', 'y')),
          at(200, track('C', 'z')),
          at(201, track('Outside', 'After the window')),
        ],
        1,
      )
      return {
        first: yield* store.topArtists({ from: 100, to: 200 }, { count: 2, offset: 0 }),
        second: yield* store.topArtists({ from: 100, to: 200 }, { count: 2, offset: 2 }),
      }
    }),
  )

  expect(result.first).toEqual({
    total: 3,
    items: [
      { artistName: 'A', artistMbids: ['mbid-a'], listenCount: 3 },
      { artistName: 'C', artistMbids: [], listenCount: 3 },
    ],
  })
  expect(result.second).toEqual({
    total: 3,
    items: [{ artistName: 'B', artistMbids: [], listenCount: 1 }],
  })
})

test('top releases skip listens without a release, and recordings group by artist', async () => {
  const result = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      yield* store.add(
        [
          at(1, track('A', 'Same title', { releaseName: 'Album', releaseMbid: 'rel-a' })),
          at(2, track('A', 'Same title', { releaseName: 'Album' })),
          at(3, track('B', 'Same title')),
        ],
        1,
      )
      const window = { from: 0, to: 10 }
      const page = { count: 10, offset: 0 }
      return {
        releases: yield* store.topReleases(window, page),
        recordings: yield* store.topRecordings(window, page),
      }
    }),
  )

  expect(result.releases).toEqual({
    total: 1,
    items: [
      {
        releaseName: 'Album',
        releaseMbid: 'rel-a',
        customCover: null,
        artistName: 'A',
        artistMbids: [],
        listenCount: 2,
      },
    ],
  })
  expect(result.recordings.total).toBe(2)
  expect(result.recordings.items.map((item) => [item.artistName, item.listenCount])).toEqual([
    ['A', 2],
    ['B', 1],
  ])
  expect(result.recordings.items[0]).toMatchObject({ releaseName: 'Album', releaseMbid: 'rel-a' })
})

test('playing now replaces the previous track and expires', async () => {
  const result = await run(
    Effect.gen(function* () {
      const store = yield* ListenStore
      yield* store.setPlayingNow(track('A', 'First'), 500)
      yield* store.setPlayingNow(track('B', 'Second'), 600)
      return {
        before: yield* store.playingNow(599),
        after: yield* store.playingNow(600),
      }
    }),
  )

  expect(Option.map(result.before, (p) => p.track.trackName)).toEqual(Option.some('Second'))
  expect(result.after).toEqual(Option.none())
})

test('a token authenticates until it is revoked, and only its hash is stored', async () => {
  const result = await run(
    Effect.gen(function* () {
      const tokens = yield* TokenStore
      const sql = yield* SqlClient.SqlClient
      const created = yield* tokens.create('Pano Scrobbler', 1000)
      const valid = yield* tokens.authenticate(created.token, 1100)
      const wrong = yield* tokens.authenticate(`${created.token}x`, 1100)
      const listed = yield* tokens.list
      const stored = yield* Effect.orDie(sql`SELECT hash FROM tokens`)
      const revoked = yield* tokens.revoke(created.summary.id)
      const revokedAgain = yield* tokens.revoke(created.summary.id)
      const afterRevoke = yield* tokens.authenticate(created.token, 1200)
      return { created, valid, wrong, listed, stored, revoked, revokedAgain, afterRevoke }
    }),
  )

  expect(result.valid).toBe(true)
  expect(result.wrong).toBe(false)
  expect(result.listed).toEqual([{ ...result.created.summary, lastUsedAt: 1100 }])
  expect(JSON.stringify(result.stored)).not.toContain(result.created.token)
  expect(result.revoked).toBe(true)
  expect(result.revokedAgain).toBe(false)
  expect(result.afterRevoke).toBe(false)
})
