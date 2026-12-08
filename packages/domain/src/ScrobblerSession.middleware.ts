import * as RpcMiddleware from 'effect/rpc/RpcMiddleware'
import * as Schema from 'effect/Schema'
import { CurrentActor } from './CurrentActor.context.ts'

/** The request carries no token, or one the owner revoked or never issued. */
export class InvalidToken extends Schema.TaggedError<
  InvalidToken,
  { readonly brand: unique symbol }
>()('InvalidToken', {}) {}

/**
 * A scrobbler acting with one of the owner's tokens, provided as the
 * {@link CurrentActor}. The ListenBrainz endpoints check the token, then call
 * the model in process as that scrobbler.
 */
export class ScrobblerSession extends RpcMiddleware.Service<
  ScrobblerSession,
  { provides: CurrentActor }
>()('Kiku/ScrobblerSession', { error: InvalidToken }) {}
