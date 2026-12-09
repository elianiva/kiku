import * as Schema from 'effect/Schema'

/** One track, named by its artist and title: the JSON of `[artist, title]`. */
export const TrackId = Schema.String.pipe(Schema.brand('TrackId'))
export type TrackId = typeof TrackId.Type

export const trackIdOf = (track: Readonly<{ artistName: string; trackName: string }>): TrackId =>
  TrackId.make(JSON.stringify([track.artistName, track.trackName]))
