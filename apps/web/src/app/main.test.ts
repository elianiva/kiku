import { Story } from 'effect/ui/testing'
import { expect, test } from 'vitest'
import { Main, Message, RevokeToken } from './main.ts'

test('a created token shows once and clears the label', () => {
  const story = Story.start(Main, {}).keepPending('owner').keepPending('tokens')

  story.send(Message.UpdatedLabel({ label: 'Pano Scrobbler' }))
  story.send(Message.SucceededCreateToken({ label: 'Pano Scrobbler', token: 'secret' }))

  expect(story.model).toEqual({
    range: 'month',
    pages: [],
    label: '',
    created: { label: 'Pano Scrobbler', token: 'secret' },
    error: null,
  })
})

test('revoking a token hides the token shown after creation', () => {
  const story = Story.start(Main, {}).keepPending('owner').keepPending('tokens')

  story.send(Message.SucceededCreateToken({ label: 'Phone', token: 'secret' }))
  story
    .send(Message.ClickedRevoke({ id: 'token-id' }))
    .expectHas(RevokeToken.make({ id: 'token-id' }))

  expect(story.model.created).toBeNull()
})

test('older, newer, and latest walk the listen pages back to the newest one', () => {
  const story = Story.start(Main, {}).keepPending('owner').keepPending('tokens')

  story.send(Message.ClickedOlder({ before: 300 }))
  story.send(Message.ClickedOlder({ before: 200 }))
  expect(story.model.pages).toEqual([300, 200])

  story.send(Message.ClickedNewer())
  story.send(Message.ClickedNewer())
  story.send(Message.ClickedNewer())
  expect(story.model.pages).toEqual([])

  story.send(Message.ClickedOlder({ before: 300 }))
  story.send(Message.ClickedOlder({ before: 200 }))
  story.send(Message.ClickedLatest())
  expect(story.model.pages).toEqual([])
})
