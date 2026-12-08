import * as Domain from '@alchemy.run/domain'

/** The caller may not do this. */
export class NotPermitted extends Domain.Rejection('NotPermitted') {}
