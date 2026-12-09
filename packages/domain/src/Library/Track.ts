import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { sha256Hex } from '../Token/Token.id.ts'

/** A track as a scrobbler described it, with the MusicBrainz IDs pulled out. */
export const Track = Schema.Struct({
  artistName: Schema.NonEmptyString,
  trackName: Schema.NonEmptyString,
  releaseName: Schema.NullOr(Schema.String),
  recordingMbid: Schema.NullOr(Schema.String),
  releaseMbid: Schema.NullOr(Schema.String),
  artistMbids: Schema.Array(Schema.String),
  /** The client's `additional_info`, kept as it was sent. */
  additionalInfo: Schema.JsonObject,
})
export type Track = typeof Track.Type

/** One play of a track. Times are Unix seconds. */
export const Listen = Schema.Struct({
  listenedAt: Schema.Int,
  track: Track,
})
export type Listen = typeof Listen.Type

/**
 * What makes two listens the same: their time, artist, and track. A client
 * that sends a listen again, or an import run twice, adds nothing.
 */
export const listenKey = (listen: Listen) =>
  `${listen.listenedAt}\u0000${listen.track.artistName}\u0000${listen.track.trackName}`

/**
 * The same artist, track, and release text always gets the same ID, like
 * ListenBrainz's MessyBrainz ID. The first 16 bytes of a SHA-256 are written
 * in UUID form, as clients expect.
 */
export const recordingMsidOf = (track: Track) =>
  Effect.promise(() =>
    sha256Hex(
      [track.artistName, track.trackName, track.releaseName ?? '']
        .map((part) => part.toLowerCase())
        .join('\u0000'),
    ),
  ).pipe(
    Effect.map((hex) =>
      [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20, 32),
      ].join('-'),
    ),
  )

export const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The owner's own cover, or one Kiku found, wins. Otherwise a release MBID
 * gives the Cover Art Archive's 250 px front image, which redirects to the
 * file or answers 404.
 */
export const coverUrl = (knownCover: string | null, releaseMbid: string | null) =>
  knownCover ??
  (releaseMbid !== null && MBID.test(releaseMbid)
    ? `https://coverartarchive.org/release/${releaseMbid.toLowerCase()}/front-250`
    : null)
