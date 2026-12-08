import * as Option from 'effect/Option'
import { expect, test } from 'vitest'
import { pickCover } from '../src/Cover/CoverSearch.ts'

/** Candidates are what Deezer and the iTunes stores returned for these searches. */
const album = (artistName: string, releaseName: string) => ({
  artistName,
  releaseName,
  url: `${artistName}/${releaseName}`,
})

test('a store title that contains the release picks the right volume', () => {
  const found = pickCover({ artistName: 'Nightcord at 25:00', releaseName: 'SEKAI ALBUM vol.3' }, [
    album('Nightcord at 25:00', 'Nightcord at 25:00 SEKAI ALBUM vol.1'),
    album('Nightcord at 25:00', 'Nightcord at 25:00 SEKAI ALBUM vol.3'),
  ])
  expect(found).toEqual(Option.some('Nightcord at 25:00/Nightcord at 25:00 SEKAI ALBUM vol.3'))
})

test('an artist name inside another artist name does not match', () => {
  const found = pickCover({ artistName: '*LUNA', releaseName: 'Rapture' }, [
    album('Luna Electra', 'Rapture - Single'),
    album('Luna Hart', 'Rapture Rising - Single'),
  ])
  expect(found).toEqual(Option.none())
})

test('an exact title wins over a longer one, and a collaboration counts', () => {
  expect(
    pickCover({ artistName: 'tuki.', releaseName: '15' }, [
      album('tuki.', '15 - Live Edition(NIPPON BUDOKAN)'),
      album('tuki.', '15'),
    ]),
  ).toEqual(Option.some('tuki./15'))
  expect(
    pickCover({ artistName: 'Hoshimachi Suisei', releaseName: 'Chatter Chatter' }, [
      album('Houshou Marine & Hoshimachi Suisei', 'Chatter Chatter - Single'),
    ]),
  ).toEqual(Option.some('Houshou Marine & Hoshimachi Suisei/Chatter Chatter - Single'))
})

test('width, case, and punctuation do not count, but a short title must match exactly', () => {
  expect(
    pickCover({ artistName: 'Vivid BAD SQUAD', releaseName: 'SEKAI ALBUM Vol.2' }, [
      album('Vivid BAD SQUAD', 'Vivid BAD SQUAD SEKAI ALBUM vol.２'),
    ]),
  ).toEqual(Option.some('Vivid BAD SQUAD/Vivid BAD SQUAD SEKAI ALBUM vol.２'))
  expect(
    pickCover({ artistName: 'tuki.', releaseName: '15' }, [album('tuki.', '15 - Live Edition')]),
  ).toEqual(Option.none())
})
