import * as Domain from '@alchemy.run/domain'
import { Kiku } from './Kiku.model.ts'

/**
 * What the owner's page reaches, behind Cloudflare Access: tokens to issue
 * and revoke, the playing track and the tokens to watch, and the library.
 */
export class OwnerApi extends Domain.Api(
  'OwnerApi',
  {
    model: Kiku,
    commands: ['IssueToken', 'RevokeToken'],
    views: ['NowPlaying', 'Tokens', 'KnownCover'],
    streams: [],
    queries: [
      'RecentListens',
      'ListenTotals',
      'TopArtists',
      'TopReleases',
      'TopRecordings',
      'ListeningActivity',
      'KnownTrack',
      'Profile',
    ],
  },
  { description: "The owner's page: scrobbler tokens and the listening library." },
) {}
