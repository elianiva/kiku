import * as Schema from 'effect/Schema'

/** A UTC calendar day, `YYYY-MM-DD`. */
export const DayId = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/)).pipe(
  Schema.brand('DayId'),
)
export type DayId = typeof DayId.Type

/** The UTC day a Unix second falls on. */
export const dayOf = (seconds: number): DayId =>
  DayId.make(new Date(seconds * 1000).toISOString().slice(0, 10))
