import * as Domain from '@alchemy.run/domain'
import * as Layer from 'effect/Layer'
import { CoverLog, CoverLogLive } from './Cover/CoverLog.projection.ts'
import { KnownCover } from './Cover/KnownCover.view.ts'
import { MissingCovers, MissingCoversLive } from './Cover/MissingCovers.query.ts'
import { ReleaseCover } from './Cover/ReleaseCover.aggregate.ts'
import { KnownTrack, KnownTrackLive } from './Library/KnownTrack.query.ts'
import { ListenLog, ListenLogLive } from './Library/ListenLog.projection.ts'
import { ListeningActivity, ListeningActivityLive } from './Library/ListeningActivity.query.ts'
import { ListeningDay } from './Library/ListeningDay.aggregate.ts'
import { ListenTotals, ListenTotalsLive } from './Library/ListenTotals.query.ts'
import { RecentListens, RecentListensLive } from './Library/RecentListens.query.ts'
import { TopArtists, TopArtistsLive } from './Library/TopArtists.query.ts'
import { TopRecordings, TopRecordingsLive } from './Library/TopRecordings.query.ts'
import { TopReleases, TopReleasesLive } from './Library/TopReleases.query.ts'
import { TrackRelease } from './Library/TrackRelease.aggregate.ts'
import { TrackReleaseLog, TrackReleaseLogLive } from './Library/TrackReleaseLog.projection.ts'
import { NowPlaying } from './Player/NowPlaying.view.ts'
import { Player } from './Player/Player.aggregate.ts'
import { ScrobblerToken } from './Token/ScrobblerToken.aggregate.ts'
import { TokenAccess } from './Token/TokenAccess.view.ts'
import { Profile, ProfileLive } from './Profile.query.ts'
import { Tokens, TokensLive } from './Token/Tokens.view.ts'

/**
 * Kiku: one person's listening history. Scrobblers record listens and the
 * playing track with the owner's tokens; the owner issues and revokes them.
 * The library lives in a store outside the model, which the queries read.
 */
export class Kiku extends Domain.Model('Kiku', {
  aggregates: [ListeningDay, Player, ScrobblerToken, ReleaseCover, TrackRelease],
  views: [NowPlaying, Tokens, TokenAccess, KnownCover],
  projections: [ListenLog, CoverLog, TrackReleaseLog],
  queries: [
    RecentListens,
    ListenTotals,
    TopArtists,
    TopReleases,
    TopRecordings,
    ListeningActivity,
    MissingCovers,
    KnownTrack,
    Profile,
  ],
  sometimes: {
    /** Kiku can be used: a scrobbler can record a listen. */
    AListenIsRecorded: (kiku) => kiku.ListeningDay.some((day) => day.state.heard.length > 0),
  },
}) {}

/**
 * The projections' and queries' implementations, and who may read the
 * tokens. They require the `LibraryStore` and the `OwnerProfile`.
 */
export const KikuHandlers = Layer.mergeAll(
  TokensLive,
  ListenLogLive,
  CoverLogLive,
  TrackReleaseLogLive,
  RecentListensLive,
  KnownTrackLive,
  ListenTotalsLive,
  TopArtistsLive,
  TopReleasesLive,
  TopRecordingsLive,
  ListeningActivityLive,
  MissingCoversLive,
  ProfileLive,
)
