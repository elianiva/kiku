import * as Schema from 'effect/Schema'

export const PlayerId = Schema.String.pipe(Schema.brand('PlayerId'))
export type PlayerId = typeof PlayerId.Type

/** Kiku serves one person, so there is one player: the owner's. */
export const OWNER_PLAYER = PlayerId.make('owner')
