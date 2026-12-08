import { Context } from 'effect'

/**
 * Kiku serves one person. `userName` is the ListenBrainz user name in API
 * paths, and `email` is the Cloudflare Access identity allowed to manage tokens.
 */
export class Owner extends Context.Service<Owner, Readonly<{ userName: string; email: string }>>()(
  'kiku/backend/Owner',
) {}
