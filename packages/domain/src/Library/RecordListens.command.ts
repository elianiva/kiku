import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { ScrobblerSession } from '../ScrobblerSession.middleware.ts'
import { TokenId } from '../Token/Token.id.ts'
import { DayId } from './ListeningDay.id.ts'
import { Listen } from './Track.ts'

/** ListenBrainz accepts at most this many listens in one submission. */
export const MAX_LISTENS = 1000

/** The listens Kiku had not heard yet, in the order the scrobbler sent them. */
export class ListensRecorded extends Domain.Event('ListensRecorded', {
  listens: Schema.Array(Listen),
  /** The token the scrobbler sent them with. */
  tokenId: TokenId,
  /** Unix seconds. */
  insertedAt: Schema.Int,
}) {}

/** A listen's time falls on another UTC day than the one it was sent to. */
export class ListenOutsideDay extends Domain.Rejection('ListenOutsideDay', {
  listenedAt: Schema.Int,
}) {}

/**
 * Record a scrobbler's listens on one UTC day. Listens Kiku already has are
 * left out, so a retry or a repeated import is safe.
 */
export class RecordListens extends Domain.Command('RecordListens', {
  middleware: [ScrobblerSession],
  input: {
    day: DayId,
    listens: Schema.Array(Listen).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_LISTENS)),
  },
  events: [ListensRecorded],
  rejects: [ListenOutsideDay, NotPermitted],
  reply: { recorded: Schema.Int },
}) {}
