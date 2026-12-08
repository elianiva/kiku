import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { Track } from '../Library/Track.ts'
import { Player } from './Player.aggregate.ts'

/**
 * The last track a scrobbler reported, and until when it shows. A reader
 * compares `until` with the time: a track past it has stopped.
 */
export class NowPlaying extends Domain.View('NowPlaying', {
  from: [Player],
  key: Player,
  state: Schema.Struct({ track: Schema.NullOr(Track), until: Schema.Int }),
  initial: { track: null, until: 0 },
  evolve: {
    PlayingNowReported: (_, e) => ({ track: e.track, until: e.until }),
  },
}) {}
