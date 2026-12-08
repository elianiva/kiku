import { expect, test } from 'vitest'
import { bucketsFor, windowFor } from '../src/Library/Range.ts'

const utc = (...parts: [number, number, number, number?]) =>
  Date.UTC(parts[0], parts[1], parts[2], parts[3] ?? 0) / 1000

const now = utc(2026, 11, 8, 9)

test('a rolling year counts by calendar month, from the month the window starts in', () => {
  const buckets = bucketsFor('year', windowFor('year', now), null)

  expect(buckets.map((bucket) => bucket.label)).toEqual([
    '2025-12',
    '2026-01',
    '2026-02',
    '2026-03',
    '2026-04',
    '2026-05',
    '2026-06',
    '2026-07',
    '2026-08',
    '2026-09',
    '2026-10',
    '2026-11',
    '2026-12',
  ])
  expect(buckets[0]).toEqual({ from: utc(2025, 11, 1), to: utc(2026, 0, 1) - 1, label: '2025-12' })
  expect(buckets.at(-1)?.to).toBe(utc(2027, 0, 1) - 1)
})

test('a rolling week has one bucket per UTC day, today included', () => {
  const buckets = bucketsFor('week', windowFor('week', now), null)

  expect(buckets.map((bucket) => bucket.label)).toEqual([
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
    '2026-12-07',
    '2026-12-08',
  ])
})

test('all time counts by month from the oldest listen, and is empty without one', () => {
  const window = windowFor('all_time', now)
  const labels = bucketsFor('all_time', window, utc(2024, 2, 5, 13)).map((b) => b.label)

  expect(labels).toHaveLength(34)
  expect([labels[0], labels[1], labels.at(-1)]).toEqual(['2024-03', '2024-04', '2026-12'])
  expect(bucketsFor('all_time', window, null)).toEqual([])
})
