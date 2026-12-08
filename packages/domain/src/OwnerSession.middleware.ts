import * as RpcMiddleware from 'effect/rpc/RpcMiddleware'
import * as Schema from 'effect/Schema'
import { CurrentActor } from './CurrentActor.context.ts'

/** The request does not carry the owner's Cloudflare Access sign-in. */
export class NotSignedIn extends Schema.TaggedError<
  NotSignedIn,
  { readonly brand: unique symbol }
>()('NotSignedIn', {}) {}

/**
 * Lets only the owner through. Cloudflare Access signs the owner in at the
 * edge; the server checks the Access token on every call and provides the
 * owner as the {@link CurrentActor}.
 */
export class OwnerSession extends RpcMiddleware.Service<OwnerSession, { provides: CurrentActor }>()(
  'Kiku/OwnerSession',
  { error: NotSignedIn },
) {}
