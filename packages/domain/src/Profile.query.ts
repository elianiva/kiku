import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import { OwnerProfile } from './Owner.ts'

/** The owner's ListenBrainz user name, which scrobblers and API paths use. */
export class Profile extends Domain.Query('Profile', {
  input: {},
  success: Schema.Struct({ userName: Schema.String }),
}) {}

export const ProfileLive = Profile.toLayer(
  Effect.map(
    OwnerProfile,
    ({ userName }) =>
      () =>
        Effect.succeed({ userName }),
  ),
)
