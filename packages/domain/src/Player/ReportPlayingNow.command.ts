import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { Track } from '../Library/Track.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { TokenId } from '../Token/Token.id.ts'
import { PlayerId } from './Player.id.ts'

/** How long a track shows as playing when the scrobbler sends no duration. */
export const DEFAULT_PLAYING_SECONDS = 10 * 60

/** A scrobbler said the owner started a track. It shows until `until`, in Unix seconds. */
export class PlayingNowReported extends Domain.Event('PlayingNowReported', {
  track: Track,
  until: Schema.Int,
  tokenId: TokenId,
}) {}

/** Show a track as playing now, for its duration or ten minutes. */
export class ReportPlayingNow extends Domain.Command('ReportPlayingNow', {
  middleware: [ScrobblerSession],
  input: {
    player: PlayerId,
    track: Track,
    durationSeconds: Schema.NullOr(Schema.Int.check(Schema.isGreaterThan(0))),
  },
  events: [PlayingNowReported],
}) {}
