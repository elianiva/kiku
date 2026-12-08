import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { NotPermitted } from '../NotPermitted.rejection.ts'
import { OwnerSession } from '../OwnerSession.middleware.ts'
import { TokenHash, TokenId } from './Token.id.ts'

export const TokenLabel = Schema.Trimmed.check(Schema.isMinLength(1), Schema.isMaxLength(100))

/** The owner issued a token for a scrobbler. Only its hash is kept. */
export class TokenIssued extends Domain.Event('TokenIssued', {
  label: Schema.String,
  hash: TokenHash,
}) {}

export class AlreadyIssued extends Domain.Rejection('AlreadyIssued') {}

/** Issue a scrobbler token. The browser makes the secret and sends only its hash. */
export class IssueToken extends Domain.Command('IssueToken', {
  middleware: [OwnerSession],
  input: { tokenId: TokenId, label: TokenLabel, hash: TokenHash },
  events: [TokenIssued],
  rejects: [AlreadyIssued, NotPermitted],
}) {}
