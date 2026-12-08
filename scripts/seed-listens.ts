// Fills a local `pnpm dev` stack with about two years of fake listens, sent
// through the ListenBrainz API like a scrobbler would. The data is made up.
//
//   pnpm seed [base-url]   (default http://localhost:5173)
//
// It issues a token through the owner's Api, which only works where
// Cloudflare Access is off, so it cannot seed a deployed stack.

import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { OWNER_API_PATH } from '@kiku/domain/Paths'
import { hashOf, TokenId } from '@kiku/domain/Token/Token.id'
import * as Effect from 'effect/Effect'
import * as FetchHttpClient from 'effect/http/FetchHttpClient'

const base = process.argv[2] ?? 'http://localhost:5173'
const DAYS = 730

const catalog: Array<[artist: string, album: string, tracks: Array<string>]> = [
  [
    '*LUNA',
    'Rapture',
    ['アトラクトライト', 'Delta V', 'インテグラル', 'Rapture', 'ハロー、プラネット'],
  ],
  [
    'Nightcord at 25:00',
    'SEKAI ALBUM vol.3',
    ['悔やむと書いてミライ', 'ジャックポットサッドガール', 'Untitled', 'カトラリー'],
  ],
  [
    'Vivid BAD SQUAD',
    'SEKAI ALBUM Vol.2',
    ['Realize', 'CRAZY', 'Ready Steady', 'ブレス・ユア・ブレス', 'Forward'],
  ],
  ['YOASOBI', 'THE BOOK 3', ['アイドル', 'セブンティーン', 'ハルカ', '勇者', '祝福']],
  [
    'Yorushika',
    'Plagiarism',
    ['又三郎', 'ただ君に晴れ', '花に亡霊', 'だから僕は音楽を辞めた', '春泥棒'],
  ],
  [
    'ずっと真夜中でいいのに。',
    '伸び仕草懲りて暇乞い',
    ['秒針を噛む', 'お勉強しといてよ', '残機', 'あいつら全員同窓会'],
  ],
  ['Ado', '狂言', ['うっせぇわ', '唱', 'Show', '踊']],
  ['Kenshi Yonezu', 'LOST CORNER', ['KICK BACK', 'Lemon', 'さよーならまたいつか！', 'LADY']],
  ['Aimer', 'Walpurgis', ['Ref:rain', '残響散歌', 'カタオモイ', 'Brave Shine']],
  ['Eve', 'Under Blue', ['廻廻奇譚', 'ファイトソング', '心海', 'ドラマツルギー']],
  ['Mrs. GREEN APPLE', 'ANTENNA', ['ケセラセラ', 'ライラック', 'Soranji', '青と夏']],
  ['King Gnu', 'CEREMONY', ['SPECIALZ', '白日', '一途', '飛行艇']],
  ['RADWIMPS', '天気の子', ['グランドエスケープ', '愛にできることはまだあるかい', 'すずめ']],
  ['LiSA', 'LANDER', ['紅蓮華', '炎', 'ADAMAS']],
  ['Official髭男dism', 'Editorial', ['Pretender', 'Subtitle', 'ミックスナッツ', 'Cry Baby']],
  ['Vaundy', 'replica', ['怪獣の花唄', '踊り子', '花占い', '東京フラッシュ']],
  ['MAISONdes', 'Noise', ['トウキョウ・シャンディ・ランデヴ', '泣きっ面にベイビー', 'ヨワネハキ']],
  ['Leo/need', 'SEKAI ALBUM Vol.2', ['needLe', 'ステラ', 'シネマ']],
  ['MORE MORE JUMP!', 'SEKAI ALBUM Vol.2', ['アイディスマイル', 'ミラクルペイント', 'ステラ']],
  [
    'Wonderlands×Showtime',
    'SEKAI ALBUM Vol.2',
    ['セカイはまだ始まってすらいない', 'ニジイロストーリーズ'],
  ],
  ['Hoshimachi Suisei', 'Specter', ['Stellar Stellar', 'ビビデバ', 'GHOST']],
  ['tuki.', '15', ['晩餐歌', 'サクラキミワタシ', 'ひゅるりらぱっぱ']],
  ['Creepy Nuts', 'LEGION', ['Bling-Bang-Bang-Born', 'オトノケ', 'かつて天才だった俺たちへ']],
  ['米津玄師', 'STRAY SHEEP', ['馬と鹿', '感電', 'パプリカ']],
  ['Tani Yuuki', 'HOMETOWN', ['W/X/Y', 'Myra', '愛言葉']],
  ['imase', '凡才', ['NIGHT DANCER', 'Happy Order?', 'ユートピア']],
  ['natori', 'Overdrive', ['Overdrive', 'セレナーデ', '金星']],
  ['Ayase', 'Ayase Works', ['夜撫でるメノウ', 'ラブカ?', 'シネマ']],
  ['Kanaria', 'Kanaria Works', ['KING', 'エンヴィーベイビー', '酔いどれ知らず']],
  ['DECO*27', 'MANNEQUIN', ['ヴァンパイア', 'ラビットホール', 'アニマル']],
]

/** Release MBIDs that have a Cover Art Archive front image, looked up on MusicBrainz. */
const releaseMbids = {
  'Yorushika|Plagiarism': '99845955-f4bb-4d60-ae95-b99964654c4a',
  'Ado|狂言': 'a1639974-9569-4f8d-a726-ac4867065463',
  'Kenshi Yonezu|LOST CORNER': '723b3869-54a6-40fd-99c5-e04799eb4bfa',
  'Aimer|Walpurgis': 'ecb05dbb-c2b3-4ff6-b282-83bcaeb05cd4',
  'Eve|Under Blue': '5fd6ec69-1120-4d2d-bf79-47238c63c880',
  'King Gnu|CEREMONY': 'c0aa98a1-6b3f-4757-8908-50ea3a6d1844',
  'RADWIMPS|天気の子': '491089ae-550e-4c90-b9aa-e09b97221d0e',
  'Official髭男dism|Editorial': 'e9ed8905-66d1-4dc8-85d2-67ab2623c787',
  'Vaundy|replica': 'c359d4d5-ce96-46f5-b684-0110101c3d29',
  '米津玄師|STRAY SHEEP': '3d0f6897-732b-472f-b629-cdc1953665fc',
  'LiSA|LANDER': '6a1a61b6-bb37-4f4c-af9d-8f21a2cd5de5',
  'Mrs. GREEN APPLE|ANTENNA': '54eb95b8-14d3-46d9-81e7-451bd1cee48d',
}

/** A small seeded generator, so every run makes the same history. */
let state = 0x6b696b75
const random = () => {
  state = (state + 0x6d2b79f5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Index `i` gets weight 1/(i+1)^s, so a few favorites take most plays. */
const zipf = (length, s) => {
  const weights = Array.from({ length }, (_, i) => 1 / (i + 1) ** s)
  const total = weights.reduce((a, b) => a + b, 0)
  return () => {
    let r = random() * total
    for (let i = 0; i < length; i++) if ((r -= weights[i]) < 0) return i
    return length - 1
  }
}

const pickArtist = zipf(catalog.length, 1.1)
const pickTrack = catalog.map(([, , tracks]) => zipf(tracks.length, 0.8))

const now = Math.floor(Date.now() / 1000)
const listens = []
for (let d = DAYS; d >= 0; d--) {
  const dayStart = Math.floor((now - d * 86400) / 86400) * 86400
  const weekday = new Date(dayStart * 1000).getUTCDay()
  // More on weekends, a slow rise over the two years, and some quiet days.
  const mood = random() < 0.08 ? 0 : 0.6 + random() * 0.8
  const target = Math.round(
    (weekday === 0 || weekday === 6 ? 70 : 45) * mood * (0.7 + (0.6 * (DAYS - d)) / DAYS),
  )
  let made = 0
  while (made < target) {
    // A session starts in the evening (UTC+7) more often than in the morning.
    let at = dayStart + Math.floor((random() < 0.6 ? 11 + random() * 6 : random() * 24) * 3600)
    const length = 5 + Math.floor(random() * 20)
    for (let i = 0; i < length && made < target && at < now; i++, made++) {
      const a = pickArtist()
      const [artist, album, tracks] = catalog[a]
      const duration = 180 + Math.floor(random() * 120)
      listens.push({
        listened_at: at,
        track_metadata: {
          artist_name: artist,
          track_name: tracks[pickTrack[a]()],
          release_name: album,
          additional_info: {
            duration_ms: duration * 1000,
            submission_client: 'kiku seed',
            ...(releaseMbids[`${artist}|${album}`] && {
              release_mbid: releaseMbids[`${artist}|${album}`],
            }),
          },
        },
      })
      at += duration
    }
    if (at >= now) break
  }
}

// The owner's Api issues the token. The script makes the secret and sends its hash.
const token = crypto.randomUUID()
await Effect.runPromise(
  Effect.gen(function* () {
    const kiku = yield* OwnerApi.clientHttp(`${base}${OWNER_API_PATH}`)
    const hash = yield* Effect.promise(() => hashOf(token))
    yield* kiku.IssueToken({ tokenId: TokenId.make(`seed-${Date.now()}`), label: 'Seed', hash })
  }).pipe(Effect.scoped, Effect.provide(FetchHttpClient.layer)),
).catch((error: unknown) => {
  throw new Error(`Could not create a token at ${base}. Is pnpm dev running?`, { cause: error })
})

const submit = async (body) => {
  const response = await fetch(`${base}/api/listenbrainz/1/submit-listens`, {
    method: 'POST',
    headers: { Authorization: `Token ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`)
}

for (let i = 0; i < listens.length; i += 1000) {
  await submit({ listen_type: 'import', payload: listens.slice(i, i + 1000) })
}
const [artist, album, tracks] = catalog[0]
await submit({
  listen_type: 'playing_now',
  payload: [
    {
      track_metadata: {
        artist_name: artist,
        track_name: tracks[0],
        release_name: album,
        additional_info: { duration_ms: 3_600_000 },
      },
    },
  ],
})

// Search music stores for the releases without an MBID, as the cron does.
const lookup = await fetch(`${base}/api/listenbrainz/1/kiku/covers/lookup?count=20`, {
  method: 'POST',
  headers: { Authorization: `Token ${token}` },
}).then((response) => response.json())
console.log(
  `Sent ${listens.length} listens to ${base}. Searched ${lookup.looked_up} releases, found ${lookup.found} covers.`,
)
