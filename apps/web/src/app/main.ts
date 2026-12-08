import { Effect, Layer, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Head, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { css } from '#styled-system/css'
import { LISTENBRAINZ_PATH } from '@kiku/rpc'
import { ListenBrainzClient } from '../platform/listenbrainz.ts'
import { ApiRpc } from '../platform/rpc.ts'
import { GetOwner, ListTokens, RecentListens, TokensTag, toApiError } from './queries.ts'

export const Message = UiSchema.TaggedEnum({
  UpdatedLabel: { label: Schema.String },
  SubmittedTokenForm: {},
  SucceededCreateToken: { label: Schema.String, token: Schema.String },
  FailedCommand: { reason: Schema.String },
  ClickedRevoke: { id: Schema.String },
  SucceededRevokeToken: {},
})
export type Message = typeof Message.Type

export class CreateToken extends Command.Service<CreateToken>()('kiku/CreateToken', {
  args: { label: Schema.String },
  success: Message,
  invalidates: () => [TokensTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const rpc = yield* ApiRpc
      return ({ label }) =>
        rpc.tokenCreate({ label }).pipe(
          Effect.mapError(toApiError),
          Effect.match({
            onSuccess: (created) =>
              Message.SucceededCreateToken({ label: created.summary.label, token: created.token }),
            onFailure: (error) => Message.FailedCommand({ reason: error.message }),
          }),
        )
    }),
  )
}

export class RevokeToken extends Command.Service<RevokeToken>()('kiku/RevokeToken', {
  args: { id: Schema.String },
  success: Message,
  invalidates: () => [TokensTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const rpc = yield* ApiRpc
      return ({ id }) =>
        rpc.tokenRevoke({ id }).pipe(
          Effect.mapError(toApiError),
          Effect.match({
            onSuccess: () => Message.SucceededRevokeToken(),
            onFailure: (error) => Message.FailedCommand({ reason: error.message }),
          }),
        )
    }),
  )
}

export const styles = {
  page: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '6',
    w: 'min(100% - 2rem, 44rem)',
    mx: 'auto',
    py: '12',
  }),
  title: css({ fontSize: '2rem', fontWeight: 'bold', letterSpacing: '-0.03em' }),
  card: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '3',
    p: '5',
    border: '1px solid',
    borderColor: 'line',
    borderRadius: '0.75rem',
    bg: 'white',
  }),
  heading: css({ fontSize: '1.1rem', fontWeight: 'semibold' }),
  muted: css({ color: 'muted', fontSize: '0.9rem' }),
  code: css({
    fontFamily: 'mono',
    fontSize: '0.85rem',
    bg: 'canvas',
    px: '2',
    py: '1',
    borderRadius: '0.35rem',
    wordBreak: 'break-all',
  }),
  form: css({ display: 'flex', gap: '2' }),
  input: css({
    flex: '1',
    px: '3',
    py: '2',
    border: '1px solid',
    borderColor: 'line',
    borderRadius: '0.5rem',
    _focusVisible: { outline: '2px solid', outlineColor: 'ink', outlineOffset: '1px' },
  }),
  button: css({
    px: '4',
    py: '2',
    border: '1px solid',
    borderColor: 'ink',
    borderRadius: '0.5rem',
    bg: 'ink',
    color: 'canvas',
    fontWeight: 'semibold',
    cursor: 'pointer',
    _hover: { bg: 'inkHover' },
    _disabled: { opacity: '0.5', cursor: 'default' },
    _focusVisible: { outline: '2px solid', outlineColor: 'ink', outlineOffset: '2px' },
  }),
  quiet: css({
    px: '3',
    py: '1',
    border: '1px solid',
    borderColor: 'line',
    borderRadius: '0.5rem',
    bg: 'white',
    cursor: 'pointer',
    _hover: { borderColor: 'ink' },
    _focusVisible: { outline: '2px solid', outlineColor: 'ink', outlineOffset: '2px' },
  }),
  list: css({ display: 'flex', flexDirection: 'column', gap: '2' }),
  row: css({
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '3',
    py: '2',
    borderTop: '1px solid',
    borderColor: 'line',
  }),
  alert: css({ color: '#b42318', fontSize: '0.9rem' }),
}

const date = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ')

/** The owner's page: the URL and tokens to set up a scrobbler, and the latest listens. */
export const Main = Html.component({
  name: 'Main',
  props: Schema.Struct({}),
  model: Schema.Struct({
    label: Schema.String,
    created: Schema.NullOr(Schema.Struct({ label: Schema.String, token: Schema.String })),
    error: Schema.NullOr(Schema.String),
  }),
  message: Message,
  queries: {
    owner: { query: GetOwner, args: () => ({}) },
    tokens: { query: ListTokens, args: () => ({}) },
    listens: {
      query: RecentListens,
      args: ({ queries }) =>
        AsyncResult.isSuccess(queries.owner)
          ? { userName: queries.owner.value.userName }
          : undefined,
    },
  },
})
  .make({
    init: () => ({ label: '', created: null, error: null }),
    update: {
      UpdatedLabel: ($, { label }) => $.evolve({ label }),
      SubmittedTokenForm: ($) =>
        $.model.label.trim() === ''
          ? $.model
          : $.evolve({ error: null }).run(CreateToken.make({ label: $.model.label.trim() })),
      SucceededCreateToken: ($, { label, token }) =>
        $.evolve({ label: '', created: { label, token } }),
      FailedCommand: ($, { reason }) => $.evolve({ error: reason }),
      ClickedRevoke: ($, { id }) =>
        $.evolve({ error: null, created: null }).run(RevokeToken.make({ id })),
      SucceededRevokeToken: ($) => $.model,
    },
    head: () => [Head.title('Kiku')],
    view: (h, model) =>
      h.main.class(styles.page).children(
        h.h1.class(styles.title).children('Kiku'),
        AsyncResult.match(h.queries.owner, {
          onInitial: () => h.p.class(styles.muted).children('Loading…'),
          onFailure: ({ cause }) =>
            h.p.class(styles.alert).attr('role', 'alert').children(String(cause)),
          onSuccess: ({ value }) =>
            h.section
              .class(styles.card)
              .children(
                h.h2.class(styles.heading).children('Scrobbler setup'),
                h.p.class(styles.muted).children('ListenBrainz URL'),
                h.code
                  .class(styles.code)
                  .children(`${location.origin}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`),
                h.p.class(styles.muted).children('User name'),
                h.code.class(styles.code).children(value.userName),
              ),
        }),
        h.section.class(styles.card).children(
          h.h2.class(styles.heading).children('Tokens'),
          h.form
            .class(styles.form)
            .on('submit', Message.SubmittedTokenForm())
            .children(
              h.input
                .class(styles.input)
                .attrs({ type: 'text', 'aria-label': 'Token label', placeholder: 'Pano Scrobbler' })
                .value(model.label)
                .on('input', ({ value }) => Message.UpdatedLabel({ label: value })),
              h.button
                .class(styles.button)
                .attr('type', 'submit')
                .disabled(h.isRunning(CreateToken) || model.label.trim() === '')
                .children('Create'),
            ),
          model.created !== null &&
            h.div
              .attr('role', 'status')
              .class(styles.list)
              .children(
                h.p
                  .class(styles.muted)
                  .children(`Copy the token for ${model.created.label} now. Kiku shows it once.`),
                h.code.class(styles.code).children(model.created.token),
              ),
          model.error !== null &&
            h.p.class(styles.alert).attr('role', 'alert').children(model.error),
          AsyncResult.match(h.queries.tokens, {
            onInitial: () => h.p.class(styles.muted).children('Loading…'),
            onFailure: () => h.p.class(styles.alert).children('Could not load the tokens.'),
            onSuccess: ({ value }) =>
              value.length === 0
                ? h.p.class(styles.muted).children('No tokens yet.')
                : h.ul.class(styles.list).children(
                    value.map((token) =>
                      h.li
                        .key(token.id)
                        .class(styles.row)
                        .children(
                          h.div.children(
                            h.p.children(token.label),
                            h.p
                              .class(styles.muted)
                              .children(
                                token.lastUsedAt === null
                                  ? `Created ${date(token.createdAt)}, never used`
                                  : `Last used ${date(token.lastUsedAt)}`,
                              ),
                          ),
                          h.button
                            .class(styles.quiet)
                            .attr('type', 'button')
                            .on('click', Message.ClickedRevoke({ id: token.id }))
                            .children('Revoke'),
                        ),
                    ),
                  ),
          }),
        ),
        h.section.class(styles.card).children(
          h.h2.class(styles.heading).children('Recent listens'),
          AsyncResult.match(h.queries.listens, {
            onInitial: () => h.p.class(styles.muted).children('Loading…'),
            onFailure: () => h.p.class(styles.alert).children('Could not load the listens.'),
            onSuccess: ({ value }) =>
              value.payload.listens.length === 0
                ? h.p.class(styles.muted).children('No listens yet.')
                : h.ul.class(styles.list).children(
                    value.payload.listens.map((listen) =>
                      h.li
                        .key(
                          `${listen.listened_at}:${listen.track_metadata.artist_name}:${listen.track_metadata.track_name}`,
                        )
                        .class(styles.row)
                        .children(
                          h.div.children(
                            h.p.children(listen.track_metadata.track_name),
                            h.p.class(styles.muted).children(listen.track_metadata.artist_name),
                          ),
                          h.p.class(styles.muted).children(date(listen.listened_at)),
                        ),
                    ),
                  ),
          }),
        ),
      ),
  })
  .pipe(
    Component.provide(
      Layer.mergeAll(
        GetOwner.layer,
        ListTokens.layer,
        RecentListens.layer.pipe(Layer.provide(ListenBrainzClient.layer)),
        CreateToken.layer,
        RevokeToken.layer,
      ),
    ),
  )
