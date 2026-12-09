import { NotSignedIn } from '@kiku/domain/OwnerSession.middleware'
import { TokenId } from '@kiku/domain/Token/Token.id'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Story } from 'effect/ui/testing'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { Main, MainNoDeps, Message, revoke } from './main.ts'

const queries = ['profile', 'tokens', 'playing', 'listens', 'latest', 'total'] as const
const stats = ['activity', 'artists', 'releases', 'recordings'] as const
const others = [...queries, ...stats].filter((name) => name !== 'tokens')

/** The page with every query still loading: these stories drive `update` only. */
const start = () =>
  [...queries, ...stats].reduce((story, name) => story.keepPending(name), Story.start(Main, {}))

test('a created token shows once and clears the label', () => {
  const story = start()

  story.send(Message.UpdatedLabel({ label: 'Pano Scrobbler' }))
  story.send(Message.SucceededCreateToken({ label: 'Pano Scrobbler', token: 'secret' }))

  expect(story.model).toEqual({
    range: 'month',
    pages: [],
    label: '',
    created: { label: 'Pano Scrobbler', token: 'secret' },
    error: null,
    copied: null,
    confirming: null,
  })
})

test('revoking a token asks first, then hides the token shown after creation', () => {
  const story = start()

  story.send(Message.SucceededCreateToken({ label: 'Phone', token: 'secret' }))
  const tokenId = TokenId.make('token-id')
  story.send(Message.ClickedRevoke({ tokenId })).expectNone()
  story.send(Message.CancelledRevoke())
  expect(story.model.confirming).toBeNull()

  story.send(Message.ClickedRevoke({ tokenId }))
  story.send(Message.ConfirmedRevoke({ tokenId })).expectHas(revoke(tokenId))

  expect(story.model.created).toBeNull()
  expect(story.model.confirming).toBeNull()
})

test('older, newer, and latest walk the listen pages back to the newest one', () => {
  const story = start()
  // A step to another page asks for its listens, which this story leaves loading.
  const step = (message: Message) => {
    const before = story.model.pages
    story.send(message)
    if (story.model.pages.join() !== before.join()) story.keepPending('listens')
  }

  step(Message.ClickedOlder({ before: 300 }))
  step(Message.ClickedOlder({ before: 200 }))
  expect(story.model.pages).toEqual([300, 200])

  step(Message.ClickedNewer())
  step(Message.ClickedNewer())
  step(Message.ClickedNewer())
  expect(story.model.pages).toEqual([])

  step(Message.ClickedOlder({ before: 300 }))
  step(Message.ClickedOlder({ before: 200 }))
  step(Message.ClickedLatest())
  expect(story.model.pages).toEqual([])
})

describe('the token list', () => {
  // The Scrobbler section shows this origin's ListenBrainz URL.
  beforeAll(() =>
    vi.stubGlobal('location', { origin: 'https://kiku.test', href: 'https://kiku.test/' }),
  )
  afterAll(() => vi.unstubAllGlobals())

  test('offers Sign in again when Access refused it, and Reload otherwise', () =>
    Effect.gen(function* () {
      const signedOut = others.reduce(
        (scene, name) => scene.keepPending(name),
        yield* HtmlScene.make(MainNoDeps, {}),
      )
      signedOut
        .loadFailed('tokens', { _tag: 'Denied', error: new NotSignedIn() })
        .expect(HtmlLocator.role('alert'))
        .toHaveText(/did not accept this sign-in/)
        .expect(HtmlLocator.role('link', { name: 'Sign in again' }))
        .toHaveAttribute('href', '/cdn-cgi/access/logout?returnTo=https%3A%2F%2Fkiku.test%2F')

      const broken = others.reduce(
        (scene, name) => scene.keepPending(name),
        yield* HtmlScene.make(MainNoDeps, {}),
      )
      broken
        .loadFailed('tokens', { _tag: 'Unknown' })
        .expect(HtmlLocator.role('alert'))
        .toHaveText(/Could not load the tokens/)
        .expect(HtmlLocator.role('link', { name: 'Reload' }))
        .toExist()
    }).pipe(Effect.scoped, Effect.runPromise))
})
