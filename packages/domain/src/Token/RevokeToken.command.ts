import * as Domain from '@alchemy.run/domain'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { OwnerSession } from '../OwnerSession.middleware.ts'
import { TokenHash, TokenId } from './Token.id.ts'

/** The owner revoked a token. Scrobblers that send it are refused from now on. */
export class TokenRevoked extends Domain.Event('TokenRevoked', { hash: TokenHash }) {}

export class NotIssued extends Domain.Rejection('NotIssued') {}

/** Revoke a scrobbler token. Revoking it again changes nothing. */
export class RevokeToken extends Domain.Command('RevokeToken', {
  middleware: [OwnerSession],
  input: { tokenId: TokenId },
  events: [TokenRevoked],
  rejects: [NotIssued, NotPermitted],
}) {}
