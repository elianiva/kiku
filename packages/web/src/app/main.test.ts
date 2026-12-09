import { Story } from 'effect/ui/testing'
import { expect, test } from 'vitest'
import { TokenId } from '@kiku/domain/Token/Token.id'
import { Main, Message, revoke } from './main.ts'

/** The page with every query still loading: these stories drive `update` only. */
const start = () => {
  const queries = ['profile', 'tokens', 'playing', 'listens', 'latest', 'total'] as const
  const stats = ['activity', 'artists', 'releases', 'recordings'] as const
  return [...queries, ...stats].reduce(
    (story, name) => story.keepPending(name),
    Story.start(Main, {}),
  )
}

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
