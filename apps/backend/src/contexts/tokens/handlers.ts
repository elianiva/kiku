import { Clock, Effect } from 'effect'
import { ApiError, TokensRpc } from '@kiku/rpc'
import { Owner } from '../owner/owner.ts'
import { TokenStore } from './store.ts'

/** The owner's token page. `AccessOwner` has already checked the caller. */
export const TokensHandlers = TokensRpc.toLayer(
  Effect.gen(function* () {
    const store = yield* TokenStore
    const owner = yield* Owner
    return TokensRpc.of({
      ownerGet: () => Effect.succeed({ userName: owner.userName, email: owner.email }),
      tokensList: () => store.list,
      tokenCreate: ({ label }) =>
        Effect.flatMap(Clock.currentTimeMillis, (ms) => store.create(label, Math.floor(ms / 1000))),
      tokenRevoke: ({ id }) =>
        Effect.flatMap(store.revoke(id), (revoked) =>
          revoked ? Effect.void : Effect.fail(new ApiError({ message: 'No token has that ID.' })),
        ),
    })
  }),
)
