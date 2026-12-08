import { Story } from 'effect/ui/testing'
import { expect, test } from 'vitest'
import { Main, Message, RevokeToken } from './main.ts'

test('a created token shows once and clears the label', () => {
  const story = Story.start(Main, {}).keepPending('owner').keepPending('tokens')

  story.send(Message.UpdatedLabel({ label: 'Pano Scrobbler' }))
  story.send(Message.SucceededCreateToken({ label: 'Pano Scrobbler', token: 'secret' }))

  expect(story.model).toEqual({
    range: 'month',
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
