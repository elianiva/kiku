import { Story } from '@alchemy.run/domain/Story'
import { it } from '@effect/vitest'
import * as Layer from 'effect/Layer'
import { owner, scrobbler, system } from '../src/Actor.ts'
import { KnownCover } from '../src/Cover/KnownCover.view.ts'
import { RecordCoverLookup, CoverLookedUp } from '../src/Cover/RecordCoverLookup.command.ts'
import { ReleaseCover } from '../src/Cover/ReleaseCover.aggregate.ts'
import { releaseIdOf } from '../src/Cover/ReleaseCover.id.ts'
import { CoverSet, SetCover } from '../src/Cover/SetCover.command.ts'
import { ReleaseSet, SetRelease } from '../src/Cover/SetRelease.command.ts'
import { CurrentActor } from '../src/CurrentActor.context.ts'
import { Kiku, KikuHandlers } from '../src/Kiku.model.ts'
import { MemoryLibraryStore } from '../src/Library/LibraryStore.ts'
import { ListeningDay } from '../src/Library/ListeningDay.aggregate.ts'
import { DayId } from '../src/Library/ListeningDay.id.ts'
import { ListenTotals } from '../src/Library/ListenTotals.query.ts'
import { RecentListens } from '../src/Library/RecentListens.query.ts'
import {
  ListenOutsideDay,
  ListensRecorded,
  RecordListens,
} from '../src/Library/RecordListens.command.ts'
import { SetTrackCover, TrackCoverSet } from '../src/Library/SetTrackCover.command.ts'
import { SetTrackRelease, TrackReleaseSet } from '../src/Library/SetTrackRelease.command.ts'
import { TopReleases } from '../src/Library/TopReleases.query.ts'
import { TrackRelease } from '../src/Library/TrackRelease.aggregate.ts'
import { trackIdOf } from '../src/Library/TrackRelease.id.ts'
import type { Listen } from '../src/Library/Track.ts'
import { NotPermitted } from '../src/NotPermitted.rejection.ts'
import { OWNER, OwnerProfile } from '../src/Owner.ts'
import { NowPlaying } from '../src/Player/NowPlaying.view.ts'
import { Player } from '../src/Player/Player.aggregate.ts'
import { OWNER_PLAYER } from '../src/Player/Player.id.ts'
import { PlayingNowReported, ReportPlayingNow } from '../src/Player/ReportPlayingNow.command.ts'
import { IssueToken, TokenIssued } from '../src/Token/IssueToken.command.ts'
import { RevokeToken, TokenRevoked } from '../src/Token/RevokeToken.command.ts'
import { ScrobblerToken } from '../src/Token/ScrobblerToken.aggregate.ts'
import { TokenHash, TokenId } from '../src/Token/Token.id.ts'
import { TokenAccess } from '../src/Token/TokenAccess.view.ts'
import { Tokens } from '../src/Token/Tokens.view.ts'

const story = Story.make(Kiku, {
  layer: KikuHandlers.pipe(
    Layer.provide(MemoryLibraryStore),
    Layer.provide(Layer.succeed(OwnerProfile, { userName: 'elianiva' })),
  ),
})

const NOW = '2026-12-08T09:00:00Z'
const nowSeconds = Date.parse(NOW) / 1000
const pano = TokenId.make('t-pano')
const hash = TokenHash.make('a'.repeat(64))
const day = DayId.make('2026-12-08')
const dayRef = ListeningDay.ref(day)

const listen = (listenedAt: number, trackName: string, releaseName = 'Sekai'): Listen => ({
  listenedAt,
  track: {
    artistName: 'Nightcord at 25:00',
    trackName,
    releaseName,
    recordingMbid: null,
    releaseMbid: null,
    artistMbids: [],
    additionalInfo: { submission_client: 'Pano Scrobbler' },
  },
})

it.effect('a listen sent twice is recorded once, so scrobblers can retry', () =>
  story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new RecordListens({ day, listens: [listen(nowSeconds - 60, 'Ener')] })),
    Story.then(
      dayRef,
      new ListensRecorded({
        listens: [listen(nowSeconds - 60, 'Ener')],
        tokenId: pano,
        insertedAt: nowSeconds,
      }),
    ),
    Story.replied({ recorded: 1 }),
    Story.when(
      new RecordListens({
        day,
        listens: [listen(nowSeconds - 60, 'Ener'), listen(nowSeconds - 30, 'Kuyamu')],
      }),
    ),
    Story.then(
      dayRef,
      new ListensRecorded({
        listens: [listen(nowSeconds - 30, 'Kuyamu')],
        tokenId: pano,
        insertedAt: nowSeconds,
      }),
    ),
    Story.replied({ recorded: 1 }),
    Story.when(new RecordListens({ day, listens: [listen(nowSeconds - 60, 'Ener')] })),
    Story.then(dayRef),
    Story.replied({ recorded: 0 }),
    Story.query(ListenTotals, {}, { count: 2, latest: nowSeconds - 30, oldest: nowSeconds - 60 }),
  ),
)

it.effect('a listen from another day is refused, and only a scrobbler records', () =>
  story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new RecordListens({ day, listens: [listen(nowSeconds - 86_400, 'Ener')] })),
    Story.rejected(new ListenOutsideDay({ listenedAt: nowSeconds - 86_400 })),
    Story.provide(CurrentActor, owner),
    Story.when(new RecordListens({ day, listens: [listen(nowSeconds, 'Ener')] })),
    Story.rejected(new NotPermitted()),
  ),
)

it.effect('only the owner issues tokens, and a revoked one stops working', () => {
  const token = ScrobblerToken.ref(pano)
  return story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new IssueToken({ tokenId: pano, label: 'Pano', hash })),
    Story.rejected(new NotPermitted()),
    Story.provide(CurrentActor, owner),
    Story.when(new IssueToken({ tokenId: pano, label: 'Pano', hash })),
    Story.then(token, new TokenIssued({ label: 'Pano', hash })),
    Story.view(TokenAccess, hash, { tokenId: pano, active: true }),
    Story.view(Tokens, OWNER, {
      tokens: [{ tokenId: pano, label: 'Pano', issuedAt: nowSeconds, lastUsedAt: null }],
    }),
    Story.when(new RevokeToken({ tokenId: pano })),
    Story.then(token, new TokenRevoked({ hash })),
    Story.view(TokenAccess, hash, { tokenId: pano, active: false }),
    Story.view(Tokens, OWNER, { tokens: [] }),
    Story.when(new RevokeToken({ tokenId: pano })),
    Story.then(token),
  )
})

it.effect('the tokens show when a scrobbler last used each one', () =>
  story(
    Story.given(ScrobblerToken.ref(pano), new TokenIssued({ label: 'Pano', hash })),
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(
      new ReportPlayingNow({
        player: OWNER_PLAYER,
        track: listen(0, 'Ener').track,
        durationSeconds: 200,
      }),
    ),
    Story.then(
      Player.ref(OWNER_PLAYER),
      new PlayingNowReported({
        track: listen(0, 'Ener').track,
        until: nowSeconds + 200,
        tokenId: pano,
      }),
    ),
    Story.view(NowPlaying, Player.ref(OWNER_PLAYER), {
      track: listen(0, 'Ener').track,
      until: nowSeconds + 200,
    }),
    Story.provide(CurrentActor, owner),
    Story.view(Tokens, OWNER, (state) => state.tokens[0]?.lastUsedAt === nowSeconds),
  ),
)

it.effect("the owner's cover wins over one Kiku found", () => {
  const release = { artistName: 'Nightcord at 25:00', releaseName: 'Sekai' }
  const id = releaseIdOf(release)
  const cover = ReleaseCover.ref(id)
  return story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new RecordListens({ day, listens: [listen(nowSeconds - 60, 'Ener')] })),
    Story.then(
      dayRef,
      new ListensRecorded({
        listens: [listen(nowSeconds - 60, 'Ener')],
        tokenId: pano,
        insertedAt: nowSeconds,
      }),
    ),
    Story.provide(CurrentActor, system('CoverSearch')),
    Story.when(new RecordCoverLookup({ release: id, ...release, url: 'https://store.test/a.jpg' })),
    Story.then(cover, new CoverLookedUp({ ...release, url: 'https://store.test/a.jpg' })),
    Story.query(
      TopReleases,
      { range: 'all_time', count: 10, offset: 0 },
      (result) =>
        result.ranked.total === 1 &&
        result.ranked.items[0]?.knownCover === 'https://store.test/a.jpg',
    ),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new SetCover({ release: id, ...release, url: 'https://me.test/b.jpg' })),
    Story.then(cover, new CoverSet({ ...release, url: 'https://me.test/b.jpg' })),
    Story.provide(CurrentActor, system('CoverSearch')),
    Story.when(new RecordCoverLookup({ release: id, ...release, url: 'https://store.test/c.jpg' })),
    Story.then(cover),
    // A track that is only playing, not yet in the library, reads the same cover.
    Story.view(KnownCover, cover, {
      ownerUrl: 'https://me.test/b.jpg',
      foundUrl: 'https://store.test/a.jpg',
      releaseMbid: null,
    }),
    Story.query(
      TopReleases,
      { range: 'all_time', count: 10, offset: 0 },
      (result) =>
        result.ranked.total === 1 && result.ranked.items[0]?.knownCover === 'https://me.test/b.jpg',
    ),
  )
})

it.effect("the owner's release MBID gives a cover, and a field left out keeps its value", () => {
  const release = { artistName: 'Nightcord at 25:00', releaseName: 'Sekai' }
  const id = releaseIdOf(release)
  const ref = ReleaseCover.ref(id)
  const mbid = '0e1c9f5a-5a3d-4b4b-9b7e-3c2d1a0f9e8d'
  const page = 'https://music.test/sekai'
  return story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new RecordListens({ day, listens: [listen(nowSeconds - 60, 'Ener')] })),
    Story.then(
      dayRef,
      new ListensRecorded({
        listens: [listen(nowSeconds - 60, 'Ener')],
        tokenId: pano,
        insertedAt: nowSeconds,
      }),
    ),
    // MBIDs are stored in lower case, so the same ID sent again changes nothing.
    Story.when(new SetRelease({ release: id, ...release, releaseMbid: mbid.toUpperCase() })),
    Story.then(ref, new ReleaseSet({ ...release, releaseMbid: mbid, pageUrl: null })),
    Story.when(new SetRelease({ release: id, ...release, releaseMbid: mbid })),
    Story.then(ref),
    Story.when(new SetRelease({ release: id, ...release, pageUrl: page })),
    Story.then(ref, new ReleaseSet({ ...release, releaseMbid: mbid, pageUrl: page })),
    Story.view(KnownCover, ref, { ownerUrl: null, foundUrl: null, releaseMbid: mbid }),
    Story.query(
      TopReleases,
      { range: 'all_time', count: 10, offset: 0 },
      (result) =>
        result.ranked.items[0]?.releaseMbid === mbid && result.ranked.items[0]?.pageUrl === page,
    ),
    Story.provide(CurrentActor, owner),
    Story.when(new SetRelease({ release: id, ...release, releaseMbid: null })),
    Story.rejected(new NotPermitted()),
  )
})

it.effect("a listen without a release counts toward the owner's release for its track", () => {
  const ref = TrackRelease.ref(trackIdOf({ artistName: 'Nightcord at 25:00', trackName: 'Ener' }))
  const names = { artistName: 'Nightcord at 25:00', trackName: 'Ener' }
  const set = (releaseName: string | null) =>
    new SetTrackRelease({ track: trackIdOf(names), ...names, releaseName })
  const releases = (expected: ReadonlyArray<readonly [string, number]>) =>
    Story.query(
      TopReleases,
      { range: 'all_time', count: 10, offset: 0 },
      (result) =>
        JSON.stringify(result.ranked.items.map((r) => [r.releaseName, r.listenCount])) ===
        JSON.stringify(expected),
    )
  const listens = [
    listen(nowSeconds - 90, 'Ener', ''),
    listen(nowSeconds - 60, 'Ener', 'Sekai'),
    listen(nowSeconds - 30, 'Kuyamu', ''),
  ]
  return story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new RecordListens({ day, listens })),
    Story.then(dayRef, new ListensRecorded({ listens, tokenId: pano, insertedAt: nowSeconds })),
    releases([['Sekai', 1]]),
    Story.when(set('Untitled')),
    Story.then(ref, new TrackReleaseSet({ ...names, releaseName: 'Untitled' })),
    Story.when(set('Untitled')),
    Story.then(ref),
    // The listen that named Sekai keeps it.
    releases([
      ['Sekai', 1],
      ['Untitled', 1],
    ]),
    Story.when(set(null)),
    Story.then(ref, new TrackReleaseSet({ ...names, releaseName: null })),
    releases([['Sekai', 1]]),
    Story.provide(CurrentActor, owner),
    Story.when(set('Untitled')),
    Story.rejected(new NotPermitted()),
  )
})

it.effect("the owner's cover for a track wins over its release's", () => {
  const names = { artistName: 'Nightcord at 25:00', trackName: 'Ener' }
  const ref = TrackRelease.ref(trackIdOf(names))
  const release = { artistName: names.artistName, releaseName: 'Sekai' }
  const set = (url: string | null) => new SetTrackCover({ track: trackIdOf(names), ...names, url })
  const covers = (expected: ReadonlyArray<readonly [string, string | null]>) =>
    Story.query(
      RecentListens,
      { before: null, after: null, count: 10 },
      (result) =>
        JSON.stringify(result.listens.map((l) => [l.track.trackName, l.knownCover])) ===
        JSON.stringify(expected),
    )
  const listens = [listen(nowSeconds - 60, 'Ener'), listen(nowSeconds - 30, 'Kuyamu')]
  return story(
    Story.clock(NOW),
    Story.provide(CurrentActor, scrobbler(pano)),
    Story.when(new RecordListens({ day, listens })),
    Story.then(dayRef, new ListensRecorded({ listens, tokenId: pano, insertedAt: nowSeconds })),
    Story.when(
      new SetCover({ release: releaseIdOf(release), ...release, url: 'https://me.test/s.png' }),
    ),
    Story.then(
      ReleaseCover.ref(releaseIdOf(release)),
      new CoverSet({ ...release, url: 'https://me.test/s.png' }),
    ),
    Story.when(set('https://me.test/ener.png')),
    Story.then(ref, new TrackCoverSet({ ...names, url: 'https://me.test/ener.png' })),
    Story.when(set('https://me.test/ener.png')),
    Story.then(ref),
    covers([
      ['Kuyamu', 'https://me.test/s.png'],
      ['Ener', 'https://me.test/ener.png'],
    ]),
    Story.when(set(null)),
    Story.then(ref, new TrackCoverSet({ ...names, url: null })),
    covers([
      ['Kuyamu', 'https://me.test/s.png'],
      ['Ener', 'https://me.test/s.png'],
    ]),
    Story.provide(CurrentActor, owner),
    Story.when(set('https://me.test/ener.png')),
    Story.rejected(new NotPermitted()),
  )
})
