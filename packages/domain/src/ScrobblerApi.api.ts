import * as Domain from '@alchemy.run/domain'
import { Kiku } from './Kiku.model.ts'

/**
 * What the ListenBrainz endpoints call in process, as a scrobbler that sent
 * a valid token or as Kiku's own cover search. Reads are public, as they are
 * on ListenBrainz.
 */
export class ScrobblerApi extends Domain.Api(
  'ScrobblerApi',
  {
    model: Kiku,
    commands: [
      'RecordListens',
      'ReportPlayingNow',
      'SetCover',
      'SetRelease',
      'SetTrackRelease',
      'SetTrackCover',
      'RecordCoverLookup',
    ],
    views: ['NowPlaying', 'KnownCover', 'KnownTrack'],
    streams: [],
    queries: [
      'RecentListens',
      'ListenTotals',
      'TopArtists',
      'TopReleases',
      'TopRecordings',
      'ListeningActivity',
      'MissingCovers',
      'Profile',
    ],
  },
  { description: 'The ListenBrainz endpoints, served to scrobblers and music sites.' },
) {}
