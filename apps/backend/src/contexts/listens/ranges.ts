import { DateTime } from 'effect'
import type { ListenBrainz } from '@kiku/rpc'
import type { Window } from './store.ts'

const DAY = 24 * 60 * 60

const rollingDays: Partial<Record<ListenBrainz.StatsRange, number>> = {
  week: 7,
  month: 30,
  quarter: 90,
  half_yearly: 182,
  year: 365,
}

/**
 * The listens a stats range covers, ending at `now` (Unix seconds). `this_*`
 * ranges start at the current UTC calendar week (from Monday), month, or year.
 * The other ranges are rolling windows, like Last.fm's periods.
 */
export const windowFor = (range: ListenBrainz.StatsRange, now: number): Window => {
  const startOf = (part: 'week' | 'month' | 'year') =>
    DateTime.toEpochMillis(
      DateTime.startOf(DateTime.makeUnsafe(now * 1000), part, { weekStartsOn: 1 }),
    ) / 1000
  switch (range) {
    case 'all_time':
      return { from: 0, to: now }
    case 'this_week':
      return { from: startOf('week'), to: now }
    case 'this_month':
      return { from: startOf('month'), to: now }
    case 'this_year':
      return { from: startOf('year'), to: now }
    default:
      return { from: now - (rollingDays[range] ?? 0) * DAY, to: now }
  }
}
