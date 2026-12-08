import * as Domain from '@alchemy.run/domain'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { CurrentActor } from '../CurrentActor.context.ts'
import { PlayerId } from './Player.id.ts'
import {
  DEFAULT_PLAYING_SECONDS,
  PlayingNowReported,
  ReportPlayingNow,
} from './ReportPlayingNow.command.ts'

/**
 * What the owner is playing. Each report replaces the last; `NowPlaying` is
 * what clients read. A report never fails: a late one simply shows briefly.
 */
export class Player extends Domain.Aggregate('Player', {
  id: PlayerId,
  state: Schema.Struct({ reports: Schema.Int }),
  initial: { reports: 0 },
  commands: [ReportPlayingNow],
  keyOf: (command) => command.player,
  decide: {
    ReportPlayingNow: Effect.fn(function* (_, cmd, { now }) {
      const actor = yield* CurrentActor
      // Only a scrobbler session sends it, so this is never refused.
      if (actor._tag !== 'Scrobbler') return []
      const seconds = Math.floor(DateTime.toEpochMillis(now) / 1000)
      return [
        new PlayingNowReported({
          track: cmd.track,
          until: seconds + (cmd.durationSeconds ?? DEFAULT_PLAYING_SECONDS),
          tokenId: actor.tokenId,
        }),
      ]
    }),
  },
  evolve: {
    PlayingNowReported: (s) => ({ reports: s.reports + 1 }),
  },
}) {}
