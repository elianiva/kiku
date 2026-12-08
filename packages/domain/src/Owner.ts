import * as Context from 'effect/Context'

/**
 * Kiku serves one person. `userName` is the ListenBrainz user name in API
 * paths. The server provides it from its configuration.
 */
export class OwnerProfile extends Context.Service<OwnerProfile, Readonly<{ userName: string }>>()(
  'Kiku/OwnerProfile',
) {}

/** Readers of the owner's tokens and of Kiku's own state key everything by this. */
export const OWNER = 'owner' as const
