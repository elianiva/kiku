// Fills a local `pnpm dev` stack with about two years of fake listens, sent
// through the ListenBrainz API like a scrobbler would. The data is made up.
//
//   pnpm seed [base-url]   (default http://localhost:5173)
//
// It creates a token through the token page's RPC, which only works where
// Cloudflare Access is off, so it cannot seed a deployed stack.

const base = process.argv[2] ?? 'http://localhost:5173'
const DAYS = 730

const catalog = [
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
          additional_info: { duration_ms: duration * 1000, submission_client: 'kiku seed' },
        },
      })
      at += duration
    }
    if (at >= now) break
  }
}

const rpc = await fetch(`${base}/api/rpc`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    _tag: 'Request',
    id: '1',
    tag: 'tokenCreate',
    payload: { label: 'Seed' },
    headers: [],
  }),
})
const token = (await rpc.json())[0]?.exit?.value?.token
if (token === undefined)
  throw new Error(`Could not create a token at ${base}. Is pnpm dev running?`)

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
console.log(`Sent ${listens.length} listens to ${base}.`)
