import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { StatsRange, Window, windowFor } from './Range.ts'

/** ListenBrainz's default page of stats and listens. */
export const DEFAULT_COUNT = 25

export const nowSeconds = Effect.map(Clock.currentTimeMillis, (ms) => Math.floor(ms / 1000))

/** The input of every ranking: a range, and the page of it. */
export const RankingInput = {
  range: StatsRange,
  count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  offset: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
}

/** Where a ranking's window ends and when it was worked out. */
export const RankingFields = { window: Window, computedAt: Schema.Int }

/** The window a range covers now. Stats are computed per request. */
export const windowNow = (range: StatsRange) =>
  Effect.map(nowSeconds, (now) => ({ window: windowFor(range, now), computedAt: now }))
