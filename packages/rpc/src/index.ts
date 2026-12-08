export { ApiError } from './errors.ts'
export * as ListenBrainz from './listenbrainz.ts'
export { API_PREFIX, LISTENBRAINZ_PATH, RPC_PATH } from './paths.ts'
export { SystemRpc, SystemStatus } from './system.ts'
export { AccessOwner, CreatedToken, Owner, TokenSummary, TokensRpc } from './tokens.ts'

import { SystemRpc } from './system.ts'
import { TokensRpc } from './tokens.ts'

/** The complete RPC contract served by the API Worker. */
export class Api extends SystemRpc.merge(TokensRpc) {}
