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

export type Bucket = Readonly<{ from: number; to: number; label: string }>

type Unit = 'day' | 'week' | 'month'

/**
 * Short ranges count by day, middle ones by week, and longer ones by month. All
 * time counts by month too, so a chart of a few years still has a shape.
 */
const unitFor = (range: ListenBrainz.StatsRange): Unit => {
  switch (range) {
    case 'this_week':
    case 'week':
    case 'this_month':
    case 'month':
      return 'day'
    case 'quarter':
    case 'half_yearly':
      return 'week'
    case 'this_year':
    case 'year':
    case 'all_time':
      return 'month'
  }
}

const step: Record<Unit, Partial<DateTime.DateTime.PartsForMath>> = {
  day: { days: 1 },
  week: { weeks: 1 },
  month: { months: 1 },
}

const labelLength: Record<Unit, number> = { day: 10, week: 10, month: 7 }

const seconds = (dateTime: DateTime.DateTime) => DateTime.toEpochMillis(dateTime) / 1000

/**
 * The UTC buckets that cover a window, oldest first. The first bucket starts
 * at the UTC day or month that holds the window's start, so it can begin
 * before it. All time starts at the oldest listen, and has no buckets without one.
 */
export const bucketsFor = (
  range: ListenBrainz.StatsRange,
  window: Window,
  oldest: number | null,
): ReadonlyArray<Bucket> => {
  const unit = unitFor(range)
  const from = range === 'all_time' ? oldest : window.from
  if (from === null) return []
  const buckets: Array<Bucket> = []
  let start = DateTime.startOf(DateTime.makeUnsafe(from * 1000), unit === 'week' ? 'day' : unit)
  while (seconds(start) <= window.to) {
    const next = DateTime.add(start, step[unit])
    buckets.push({
      from: seconds(start),
      to: seconds(next) - 1,
      label: DateTime.formatIso(start).slice(0, labelLength[unit]),
    })
    start = next
  }
  return buckets
}
