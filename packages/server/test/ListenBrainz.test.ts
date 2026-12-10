import * as Domain from '@alchemy.run/domain'
import { owner } from '@kiku/domain/Actor'
import { CurrentActor } from '@kiku/domain/CurrentActor.context'
import { Kiku, KikuHandlers } from '@kiku/domain/Kiku.model'
import { LibraryStore } from '@kiku/domain/Library/LibraryStore'
import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { OwnerSession } from '@kiku/domain/OwnerSession.middleware'
import { LISTENBRAINZ_PATH } from '@kiku/domain/Paths'
import { RuntimeContext } from 'alchemy/RuntimeContext'
import { hashOf, TokenId } from '@kiku/domain/Token/Token.id'
import * as Effect from 'effect/Effect'
import * as HttpRouter from 'effect/http/HttpRouter'
import * as HttpServer from 'effect/http/HttpServer'
import * as Layer from 'effect/Layer'
import * as ManagedRuntime from 'effect/ManagedRuntime'
import * as Option from 'effect/Option'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { CoverSearch } from '../src/Cover/CoverSearch.ts'
import { libraryOn } from '../src/Library/D1LibraryStore.ts'
import { ListenBrainzRoutes } from '../src/ListenBrainz/ListenBrainzHandlers.ts'
import { OwnerProfileLive } from '../src/Site.ts'
import { sqliteQueryDatabase } from './sqliteD1.ts'

/**
 * These tests send the raw requests a scrobbler sends, so they check the wire
 * format clients depend on: paths, the `Token` header, and the JSON envelopes.
 * The model runs in memory, with the library in SQLite behind the D1 store.
 */
const base = `https://kiku.test${LISTENBRAINZ_PATH}`
const token = 'a-scrobbler-secret'

/** Releases the fake store search was asked for, as `artist/release`. */
let searched: Array<string>

/** Finds a cover only for releases named `Found`. */
const FakeCoverSearch = Layer.succeed(CoverSearch, {
  find: (release) =>
    Effect.sync(() => {
      searched.push(`${release.artistName}/${release.releaseName}`)
      return release.releaseName === 'Found'
        ? Option.some(`https://store.test/${release.artistName}.jpg`)
        : Option.none()
    }),
})

const asOwner = Layer.succeed(OwnerSession, (effect) =>
  Effect.provideService(effect, CurrentActor, owner),
)

const worldLayer = () =>
  Kiku.layer(KikuHandlers).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.sync(LibraryStore, () => libraryOn(sqliteQueryDatabase())),
        OwnerProfileLive,
        FakeCoverSearch,
      ),
    ),
    Layer.provideMerge(Domain.InMemory),
    // The SQLite store reaches no binding, so the runtime context is only a type.
    Layer.merge(RuntimeContext.phantom),
  )

let runtime: ManagedRuntime.ManagedRuntime<Layer.Success<ReturnType<typeof worldLayer>>, never>
let handler: (request: Request) => Promise<Response>
let dispose: () => Promise<void>

beforeEach(async () => {
  searched = []
  const world = worldLayer()
  runtime = ManagedRuntime.make(world)
  const web = HttpRouter.toWebHandler(
    ListenBrainzRoutes.pipe(Layer.provide(world), Layer.provide(HttpServer.layerServices)),
    { memoMap: runtime.memoMap, disableLogger: true },
  )
  // The routes reach the model per request, through the runtime's services.
  const context = await runtime.runPromise(Effect.context<Layer.Success<typeof world>>())
  handler = (request) => web.handler(request, context)
  dispose = web.dispose
  await runtime.runPromise(
    Effect.gen(function* () {
      const kiku = yield* OwnerApi.clientInProcess.pipe(Effect.provide(asOwner))
      const hash = yield* Effect.promise(() => hashOf(token))
      yield* kiku.IssueToken(
        { tokenId: TokenId.make('t-pano'), label: 'Pano Scrobbler', hash },
        { consistency: 'strong' },
      )
    }).pipe(Effect.scoped, Effect.orDie),
  )
})

afterEach(async () => {
  await dispose()
  await runtime.dispose()
})

const call = async (path: string, init: RequestInit = {}) => {
  const response = await handler(new Request(`${base}${path}`, init))
  const text = await response.text()
  return { status: response.status, body: text === '' ? undefined : JSON.parse(text) }
}

/** A read after a write: the library projection catches up shortly after the commit. */
const settled = (path: string, init?: RequestInit) =>
  expect.poll(async () => (await call(path, init)).body, { timeout: 5000, interval: 20 })

const submit = (body: unknown, auth = `Token ${token}`) =>
  call('/submit-listens', {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

const listen = (listenedAt: number | undefined, artist: string, trackName: string) => ({
  ...(listenedAt === undefined ? {} : { listened_at: listenedAt }),
  track_metadata: {
    artist_name: artist,
    track_name: trackName,
    release_name: 'Release',
    additional_info: { submission_client: 'Pano Scrobbler', duration_ms: 200000 },
  },
})

test('validate-token answers the way ListenBrainz clients expect', async () => {
  expect(await call('/validate-token', { headers: { Authorization: `Token ${token}` } })).toEqual({
    status: 200,
    body: { code: 200, message: 'Token valid.', valid: true, user_name: 'elianiva' },
  })
  expect(await call(`/validate-token?token=${token}`)).toMatchObject({
    status: 200,
    body: { valid: true },
  })
  expect(await call('/validate-token', { headers: { Authorization: 'Token nope' } })).toEqual({
    status: 200,
    body: { code: 200, message: 'Token invalid.', valid: false },
  })
  expect(await call('/validate-token')).toEqual({
    status: 400,
    body: { code: 400, error: 'You need to provide an Authorization token.' },
  })
})

test('submit-listens refuses a missing or unknown token with a ListenBrainz error body', async () => {
  const body = { listen_type: 'single', payload: [listen(100, 'A', 'x')] }

  expect(await submit(body, 'Token wrong')).toEqual({
    status: 401,
    body: { code: 401, error: 'Invalid authorization token.' },
  })
  expect(await submit(body, '')).toMatchObject({ status: 401 })
  expect((await call('/user/elianiva/listen-count')).body).toEqual({ payload: { count: 0 } })
})

test('a submitted listen comes back from the listens endpoint in ListenBrainz shape', async () => {
  expect(
    await submit({ listen_type: 'single', payload: [listen(1700000000, 'Aimer', 'Ref:rain')] }),
  ).toEqual({ status: 200, body: { status: 'ok' } })

  await settled('/user/elianiva/listen-count').toEqual({ payload: { count: 1 } })
  const { status, body } = await call('/user/elianiva/listens?count=10')

  expect(status).toBe(200)
  expect(body.payload).toMatchObject({
    count: 1,
    user_id: 'elianiva',
    latest_listen_ts: 1700000000,
    oldest_listen_ts: 1700000000,
  })
  expect(body.payload.listens[0]).toMatchObject({
    listened_at: 1700000000,
    user_name: 'elianiva',
    track_metadata: {
      artist_name: 'Aimer',
      track_name: 'Ref:rain',
      release_name: 'Release',
      additional_info: { submission_client: 'Pano Scrobbler', duration_ms: 200000 },
    },
  })
})

test('playing_now shows on the playing-now endpoint and is not stored as a listen', async () => {
  expect(
    await submit({
      listen_type: 'playing_now',
      payload: [listen(undefined, 'Eve', 'Kaikai Kitan')],
    }),
  ).toMatchObject({ status: 200 })

  await settled('/user/elianiva/playing-now').toMatchObject({
    payload: {
      count: 1,
      playing_now: true,
      listens: [{ track_metadata: { artist_name: 'Eve', track_name: 'Kaikai Kitan' } }],
    },
  })
  expect((await call('/user/elianiva/listen-count')).body).toEqual({ payload: { count: 0 } })
})

test("the playing track shows the owner's cover for it, else its owner's release's", async () => {
  const playingCover = async () =>
    (await call('/user/elianiva/playing-now')).body.payload.listens[0]?.track_metadata.cover_url
  await submit({
    listen_type: 'playing_now',
    payload: [{ track_metadata: { artist_name: 'Eve', track_name: 'Kaikai Kitan' } }],
  })
  await post('/kiku/releases', {
    releases: [{ artist_name: 'Eve', release_name: 'Album', cover_url: 'https://img.test/a.png' }],
  })
  await post('/kiku/tracks', {
    tracks: [{ artist_name: 'Eve', track_name: 'Kaikai Kitan', release_name: 'Album' }],
  })
  await expect.poll(playingCover, { timeout: 5000, interval: 20 }).toBe('https://img.test/a.png')
  await post('/kiku/tracks', {
    tracks: [
      { artist_name: 'Eve', track_name: 'Kaikai Kitan', cover_url: 'https://img.test/k.png' },
    ],
  })
  await expect.poll(playingCover, { timeout: 5000, interval: 20 }).toBe('https://img.test/k.png')
})

test('malformed submissions fail with 400', async () => {
  expect(await submit({ listen_type: 'single', payload: [listen(undefined, 'A', 'x')] })).toEqual({
    status: 400,
    body: { code: 400, error: 'JSON document must contain the key listened_at.' },
  })
  expect(
    await submit({ listen_type: 'single', payload: [listen(1, 'A', 'x'), listen(2, 'A', 'y')] }),
  ).toMatchObject({ status: 400 })
  expect(await submit({ listen_type: 'import', payload: [] })).toMatchObject({ status: 400 })
  expect(await submit({ listen_type: 'sideways', payload: [listen(1, 'A', 'x')] })).toMatchObject({
    status: 400,
  })
  expect((await call('/user/elianiva/listen-count')).body).toEqual({ payload: { count: 0 } })
})

test('an import across days feeds the stats endpoints, and other user names are unknown', async () => {
  const day = 86_400
  await submit({
    listen_type: 'import',
    payload: [
      listen(10, 'A', 'x'),
      listen(day + 11, 'B', 'x'),
      listen(2 * day + 12, 'A', 'y'),
      listen(2 * day + 12, 'A', 'y'),
    ],
  })

  await settled('/user/elianiva/listen-count').toEqual({ payload: { count: 3 } })
  const artists = await call('/stats/user/elianiva/artists?range=all_time&count=1')

  expect(artists.status).toBe(200)
  expect(artists.body.payload).toMatchObject({
    user_id: 'elianiva',
    range: 'all_time',
    count: 1,
    offset: 0,
    total_artist_count: 2,
    artists: [{ artist_name: 'A', artist_mbids: [], listen_count: 2 }],
  })
  expect((await call('/stats/user/elianiva/recordings')).body.payload.total_recording_count).toBe(3)
  expect((await call('/stats/user/elianiva/releases')).body.payload.releases).toEqual([
    {
      release_name: 'Release',
      release_mbid: null,
      artist_name: 'A',
      artist_mbids: [],
      listen_count: 2,
      cover_url: null,
      page_url: null,
    },
    {
      release_name: 'Release',
      release_mbid: null,
      artist_name: 'B',
      artist_mbids: [],
      listen_count: 1,
      cover_url: null,
      page_url: null,
    },
  ])
  expect(await call('/user/someone-else/listens')).toEqual({
    status: 404,
    body: { code: 404, error: 'Cannot find user: someone-else' },
  })
  expect(await call('/user/elianiva/listens?min_ts=1&max_ts=2')).toMatchObject({ status: 400 })
})

test('listening activity sums the listens in each bucket', async () => {
  const day = (y: number, m: number, d: number, h = 12) => Date.UTC(y, m, d, h) / 1000
  await submit({
    listen_type: 'import',
    payload: [
      listen(day(2024, 2, 5), 'A', 'x'),
      listen(day(2025, 5, 1, 0), 'A', 'y'),
      listen(day(2025, 11, 31, 23), 'B', 'x'),
    ],
  })

  await settled('/user/elianiva/listen-count').toEqual({ payload: { count: 3 } })
  const { status, body } = await call('/stats/user/elianiva/listening-activity?range=all_time')

  expect(status).toBe(200)
  const buckets: ReadonlyArray<{ time_range: string; listen_count: number }> =
    body.payload.listening_activity
  const count = (month: string) => buckets.find((b) => b.time_range === month)?.listen_count
  expect(buckets[0]).toEqual({
    from_ts: day(2024, 2, 1, 0),
    to_ts: day(2024, 3, 1, 0) - 1,
    time_range: '2024-03',
    listen_count: 1,
  })
  expect([count('2024-04'), count('2025-06'), count('2025-12'), count('2026-01')]).toEqual([
    0, 1, 1, 0,
  ])
})

const onRelease = (at: number, artist: string, release: string, extra = {}) => ({
  listened_at: at,
  track_metadata: {
    artist_name: artist,
    track_name: `${artist} ${at}`,
    release_name: release,
    additional_info: extra,
  },
})

const post = (path: string, body?: unknown, auth = `Token ${token}`) =>
  call(path, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

const releaseCovers = async () =>
  Object.fromEntries(
    (await call('/stats/user/elianiva/releases')).body.payload.releases.map(
      (r: { artist_name: string; release_name: string; cover_url: string | null }) => [
        `${r.artist_name}/${r.release_name}`,
        r.cover_url,
      ],
    ),
  )

test("the owner's cover wins, a release MBID falls back to the Cover Art Archive", async () => {
  const mbid = '0E1C9F5A-5A3D-4B4B-9B7E-3C2D1A0F9E8D'
  await submit({
    listen_type: 'import',
    payload: [
      onRelease(10, 'A', 'Tagged', { release_mbid: mbid }),
      onRelease(11, 'A', 'Tagged', { release_mbid: mbid }),
      onRelease(12, 'B', 'Untagged'),
      onRelease(13, 'C', 'Mine'),
      onRelease(14, 'C', 'Mine'),
    ],
  })
  const auth = { headers: { Authorization: `Token ${token}` } }

  await settled('/kiku/covers/missing', auth).toEqual({
    payload: {
      count: 2,
      offset: 0,
      total: 2,
      releases: [
        { artist_name: 'C', release_name: 'Mine', listen_count: 2 },
        { artist_name: 'B', release_name: 'Untagged', listen_count: 1 },
      ],
    },
  })

  // Any absolute URL is accepted, so the owner's tools may use their own scheme.
  // The later update for B/Untagged removes the earlier one.
  expect(
    await post('/kiku/covers', {
      covers: [
        { artist_name: 'C', release_name: 'Mine', cover_url: 'covers://mine.png' },
        { artist_name: 'B', release_name: 'Untagged', cover_url: 'https://img.test/b.png' },
        { artist_name: 'B', release_name: 'Untagged', cover_url: null },
      ],
    }),
  ).toEqual({ status: 200, body: { status: 'ok' } })

  await expect.poll(releaseCovers, { timeout: 5000, interval: 20 }).toEqual({
    'C/Mine': 'covers://mine.png',
    'A/Tagged': `https://coverartarchive.org/release/${mbid.toLowerCase()}/front-250`,
    'B/Untagged': null,
  })
  const listens = (await call('/user/elianiva/listens?count=1')).body.payload.listens
  expect(listens[0].track_metadata.cover_url).toBe('covers://mine.png')
  expect((await call('/kiku/covers/missing', auth)).body.payload.releases).toEqual([
    { artist_name: 'B', release_name: 'Untagged', listen_count: 1 },
  ])

  expect(
    await post('/kiku/covers', {
      covers: [{ artist_name: 'C', release_name: 'Mine', cover_url: 'mine.png' }],
    }),
  ).toMatchObject({ status: 400 })
  expect(await post('/kiku/covers', { covers: [] }, 'Token wrong')).toMatchObject({ status: 401 })
})

test('a cover lookup searches each release once and never overrides the owner', async () => {
  await submit({
    listen_type: 'import',
    payload: [
      onRelease(10, 'A', 'Found'),
      onRelease(11, 'A', 'Found'),
      onRelease(12, 'B', 'Lost'),
      onRelease(13, 'C', 'Tagged', { release_mbid: '0e1c9f5a-5a3d-4b4b-9b7e-3c2d1a0f9e8d' }),
      onRelease(14, 'D', 'Mine'),
    ],
  })
  await post('/kiku/covers', {
    covers: [{ artist_name: 'D', release_name: 'Mine', cover_url: 'https://img.test/d.png' }],
  })
  const auth = { headers: { Authorization: `Token ${token}` } }
  await settled('/kiku/covers/missing', auth).toMatchObject({ payload: { total: 2 } })

  expect(await post('/kiku/covers/lookup')).toEqual({
    status: 200,
    body: { looked_up: 2, found: 1 },
  })
  // Most played first; releases with an MBID or the owner's cover are skipped.
  expect(searched).toEqual(['A/Found', 'B/Lost'])
  await expect
    .poll(async () => (await releaseCovers())['A/Found'], { timeout: 5000, interval: 20 })
    .toBe('https://store.test/A.jpg')
  // A miss is not searched again until the retry interval passes.
  await settled('/kiku/covers/missing', auth).toMatchObject({
    payload: { releases: [{ artist_name: 'B', release_name: 'Lost', listen_count: 1 }] },
  })
  expect((await post('/kiku/covers/lookup')).body).toEqual({ looked_up: 0, found: 0 })

  await post('/kiku/covers', {
    covers: [{ artist_name: 'A', release_name: 'Found', cover_url: 'https://img.test/a.png' }],
  })
  await expect
    .poll(async () => (await releaseCovers())['A/Found'], { timeout: 5000, interval: 20 })
    .toBe('https://img.test/a.png')
})

test('the owner backfills release MBIDs, album pages, and covers in one call', async () => {
  const mbid = '0E1C9F5A-5A3D-4B4B-9B7E-3C2D1A0F9E8D'
  await submit({
    listen_type: 'import',
    payload: [onRelease(10, 'A', 'Tagged'), onRelease(11, 'B', 'Mine'), onRelease(12, 'C', 'Bare')],
  })
  const auth = { headers: { Authorization: `Token ${token}` } }
  await settled('/kiku/covers/missing', auth).toMatchObject({ payload: { total: 3 } })

  // Two updates for A/Tagged merge: the page from the first, the MBID from the second.
  expect(
    await post('/kiku/releases', {
      releases: [
        { artist_name: 'A', release_name: 'Tagged', page_url: 'https://music.test/a' },
        { artist_name: 'A', release_name: 'Tagged', release_mbid: mbid },
        { artist_name: 'B', release_name: 'Mine', cover_url: 'https://img.test/b.png' },
      ],
    }),
  ).toEqual({ status: 200, body: { status: 'ok' } })

  const releases = async () =>
    Object.fromEntries(
      (await call('/stats/user/elianiva/releases')).body.payload.releases.map(
        (r: {
          artist_name: string
          release_name: string
          release_mbid: string | null
          cover_url: string | null
          page_url: string | null
        }) => [`${r.artist_name}/${r.release_name}`, [r.release_mbid, r.cover_url, r.page_url]],
      ),
    )
  await expect.poll(releases, { timeout: 5000, interval: 20 }).toEqual({
    'A/Tagged': [
      mbid.toLowerCase(),
      `https://coverartarchive.org/release/${mbid.toLowerCase()}/front-250`,
      'https://music.test/a',
    ],
    'B/Mine': [null, 'https://img.test/b.png', null],
    'C/Bare': [null, null, null],
  })
  expect((await call('/kiku/covers/missing', auth)).body.payload.releases).toEqual([
    { artist_name: 'C', release_name: 'Bare', listen_count: 1 },
  ])

  // Clearing the page keeps the MBID.
  await post('/kiku/releases', {
    releases: [{ artist_name: 'A', release_name: 'Tagged', page_url: null }],
  })
  await expect
    .poll(async () => (await releases())['A/Tagged'], { timeout: 5000, interval: 20 })
    .toEqual([
      mbid.toLowerCase(),
      `https://coverartarchive.org/release/${mbid.toLowerCase()}/front-250`,
      null,
    ])

  for (const bad of [{ release_mbid: 'not-an-mbid' }, { page_url: 'music.test/a' }]) {
    expect(
      await post('/kiku/releases', {
        releases: [{ artist_name: 'A', release_name: 'Tagged', ...bad }],
      }),
    ).toMatchObject({ status: 400 })
  }
  expect(await post('/kiku/releases', { releases: [] }, 'Token wrong')).toMatchObject({
    status: 401,
  })
})

test('the owner names the release of tracks scrobbled without one, which lights up its cover', async () => {
  const bare = (at: number, trackName: string) => ({
    listened_at: at,
    track_metadata: { artist_name: 'A', track_name: trackName },
  })
  await submit({ listen_type: 'import', payload: [bare(10, 'x'), bare(11, 'x'), bare(12, 'y')] })
  // The cover is staged first, as the owner's tools did, and attaches to nothing yet.
  await post('/kiku/releases', {
    releases: [{ artist_name: 'A', release_name: 'Album', cover_url: 'https://img.test/a.png' }],
  })
  await settled('/user/elianiva/listen-count').toMatchObject({ payload: { count: 3 } })
  expect((await call('/stats/user/elianiva/releases')).body.payload.total_release_count).toBe(0)

  expect(
    await post('/kiku/tracks', {
      tracks: [
        { artist_name: 'A', track_name: 'x', release_name: 'Wrong' },
        { artist_name: 'A', track_name: 'x', release_name: 'Album' },
      ],
    }),
  ).toEqual({ status: 200, body: { status: 'ok' } })
  await expect.poll(releaseCovers, { timeout: 5000, interval: 20 }).toEqual({
    'A/Album': 'https://img.test/a.png',
  })
  expect(
    (await call('/user/elianiva/listens')).body.payload.listens.map(
      (l: { track_metadata: { track_name: string; release_name: string | null } }) => [
        l.track_metadata.track_name,
        l.track_metadata.release_name,
      ],
    ),
  ).toEqual([
    ['y', null],
    ['x', 'Album'],
    ['x', 'Album'],
  ])

  // A track's own cover wins over its release's, and an update that leaves out
  // the release keeps it.
  expect(
    await post('/kiku/tracks', {
      tracks: [
        { artist_name: 'A', track_name: 'x', cover_url: 'https://img.test/x.png' },
        { artist_name: 'A', track_name: 'y', cover_url: 'https://img.test/y.png' },
      ],
    }),
  ).toEqual({ status: 200, body: { status: 'ok' } })
  const covers = async () =>
    (await call('/user/elianiva/listens')).body.payload.listens.map(
      (l: { track_metadata: { release_name: string | null; cover_url: string | null } }) => [
        l.track_metadata.release_name,
        l.track_metadata.cover_url,
      ],
    )
  await expect.poll(covers, { timeout: 5000, interval: 20 }).toEqual([
    [null, 'https://img.test/y.png'],
    ['Album', 'https://img.test/x.png'],
    ['Album', 'https://img.test/x.png'],
  ])
  await post('/kiku/tracks', { tracks: [{ artist_name: 'A', track_name: 'x', cover_url: null }] })
  await expect.poll(covers, { timeout: 5000, interval: 20 }).toEqual([
    [null, 'https://img.test/y.png'],
    ['Album', 'https://img.test/a.png'],
    ['Album', 'https://img.test/a.png'],
  ])

  expect(
    await post('/kiku/tracks', {
      tracks: [{ artist_name: 'A', track_name: 'y', cover_url: 'not a url' }],
    }),
  ).toMatchObject({ status: 400 })
  expect(
    await post('/kiku/tracks', {
      tracks: [{ artist_name: 'A', track_name: 'x', release_name: '' }],
    }),
  ).toMatchObject({ status: 400 })
  expect(await post('/kiku/tracks', { tracks: [] }, 'Token wrong')).toMatchObject({ status: 401 })
})
