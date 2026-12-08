import { D1Client } from '@effect/sql-d1'
import { Effect, Layer } from 'effect'
import { beforeEach, expect, test } from 'vitest'
import { LISTENBRAINZ_PATH } from '@kiku/rpc'
import { TokenStore } from './contexts/tokens/store.ts'
import { handlerFor } from './handler.ts'
import { D1TokenStore } from './platform/d1-token-store.ts'
import { AccessOwnerDev } from './platform/access.ts'
import { sqliteD1 } from './platform/sqlite-d1.ts'

/**
 * These tests send the raw requests a scrobbler sends, so they check the wire
 * format clients depend on: paths, the `Token` header, and the JSON envelopes.
 */
const base = `https://kiku.test${LISTENBRAINZ_PATH}`

let handler: ReturnType<typeof handlerFor>
let token: string

beforeEach(async () => {
  const db = sqliteD1()
  handler = handlerFor({
    db,
    owner: { userName: 'elianiva', email: 'owner@example.com' },
    access: AccessOwnerDev,
  })
  token = await Effect.runPromise(
    Effect.gen(function* () {
      const tokens = yield* TokenStore
      return (yield* tokens.create('Pano Scrobbler', 1)).token
    }).pipe(Effect.provide(D1TokenStore.pipe(Layer.provide(D1Client.layer({ db })), Layer.orDie))),
  )
})

const call = async (path: string, init: RequestInit = {}) => {
  const response = await handler.handler(new Request(`${base}${path}`, init))
  const text = await response.text()
  return { status: response.status, body: text === '' ? undefined : JSON.parse(text) }
}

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

  const playing = await call('/user/elianiva/playing-now')

  expect(playing.body.payload).toMatchObject({ count: 1, playing_now: true })
  expect(playing.body.payload.listens[0].track_metadata).toMatchObject({
    artist_name: 'Eve',
    track_name: 'Kaikai Kitan',
  })
  expect((await call('/user/elianiva/listen-count')).body).toEqual({ payload: { count: 0 } })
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

test('an import feeds the stats endpoints, and other user names are unknown', async () => {
  await submit({
    listen_type: 'import',
    payload: [
      listen(10, 'A', 'x'),
      listen(11, 'B', 'x'),
      listen(12, 'A', 'y'),
      listen(12, 'A', 'y'),
    ],
  })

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
    },
    {
      release_name: 'Release',
      release_mbid: null,
      artist_name: 'B',
      artist_mbids: [],
      listen_count: 1,
      cover_url: null,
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

test("the owner's cover wins, a release MBID falls back to the Cover Art Archive", async () => {
  const mbid = '0E1C9F5A-5A3D-4B4B-9B7E-3C2D1A0F9E8D'
  const onRelease = (at: number, artist: string, release: string, releaseMbid?: string) => ({
    listened_at: at,
    track_metadata: {
      artist_name: artist,
      track_name: `${artist} ${at}`,
      release_name: release,
      additional_info: releaseMbid === undefined ? {} : { release_mbid: releaseMbid },
    },
  })
  await submit({
    listen_type: 'import',
    payload: [
      onRelease(10, 'A', 'Tagged', mbid),
      onRelease(11, 'A', 'Tagged', mbid),
      onRelease(12, 'B', 'Untagged'),
      onRelease(13, 'C', 'Mine'),
      onRelease(14, 'C', 'Mine'),
    ],
  })
  const covers = (body: unknown, auth = `Token ${token}`) =>
    call('/kiku/covers', {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const missing = () =>
    call('/kiku/covers/missing', { headers: { Authorization: `Token ${token}` } })

  expect((await missing()).body.payload).toEqual({
    count: 2,
    offset: 0,
    total: 2,
    releases: [
      { artist_name: 'C', release_name: 'Mine', listen_count: 2 },
      { artist_name: 'B', release_name: 'Untagged', listen_count: 1 },
    ],
  })

  // Any absolute URL is accepted, so the owner's tools may use their own scheme.
  // The later update for B/Untagged removes the earlier one.
  expect(
    await covers({
      covers: [
        { artist_name: 'C', release_name: 'Mine', cover_url: 'covers://mine.png' },
        { artist_name: 'B', release_name: 'Untagged', cover_url: 'https://img.test/b.png' },
        { artist_name: 'B', release_name: 'Untagged', cover_url: null },
      ],
    }),
  ).toEqual({ status: 200, body: { status: 'ok' } })

  const releases = (await call('/stats/user/elianiva/releases')).body.payload.releases
  expect(
    releases.map((r: { release_name: string; cover_url: string | null }) => r.cover_url),
  ).toEqual([
    'covers://mine.png',
    `https://coverartarchive.org/release/${mbid.toLowerCase()}/front-250`,
    null,
  ])
  const listens = (await call('/user/elianiva/listens?count=1')).body.payload.listens
  expect(listens[0].track_metadata.cover_url).toBe('covers://mine.png')
  expect((await missing()).body.payload.releases).toEqual([
    { artist_name: 'B', release_name: 'Untagged', listen_count: 1 },
  ])

  expect(
    await covers({ covers: [{ artist_name: 'C', release_name: 'Mine', cover_url: 'mine.png' }] }),
  ).toMatchObject({ status: 400 })
  expect(await covers({ covers: [] }, 'Token wrong')).toMatchObject({ status: 401 })
})
