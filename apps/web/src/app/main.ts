import { Effect, Layer, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Head, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { LISTENBRAINZ_PATH } from '@kiku/rpc'
import { ApiRpc } from '../platform/rpc.ts'
import {
  Activity,
  GetOwner,
  ListTokens,
  PlayingNow,
  QueriesLive,
  Range,
  RecentListens,
  TokensTag,
  TopArtists,
  TopRecordings,
  TopReleases,
  toApiError,
} from './queries.ts'
import { ActivityChart, Cover, RankedList, formatCount, formatWhen, styles } from './ui.ts'

export const Message = UiSchema.TaggedEnum({
  SelectedRange: { range: Range },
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

export { styles }

const ranges: ReadonlyArray<readonly [Range, string]> = [
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['all_time', 'All time'],
]

const statsArgs = ($: {
  readonly model: { readonly range: Range }
  readonly queries: {
    readonly owner: AsyncResult.AsyncResult<{ readonly userName: string }, unknown>
  }
}) =>
  AsyncResult.isSuccess($.queries.owner)
    ? { userName: $.queries.owner.value.userName, range: $.model.range }
    : undefined

const userArgs = ($: {
  readonly queries: {
    readonly owner: AsyncResult.AsyncResult<{ readonly userName: string }, unknown>
  }
}) =>
  AsyncResult.isSuccess($.queries.owner) ? { userName: $.queries.owner.value.userName } : undefined

const Model = Schema.Struct({
  range: Range,
  label: Schema.String,
  created: Schema.NullOr(Schema.Struct({ label: Schema.String, token: Schema.String })),
  error: Schema.NullOr(Schema.String),
})

const MainDef = Html.component({
  name: 'Main',
  props: Schema.Struct({}),
  model: Model,
  message: Message,
  queries: {
    owner: { query: GetOwner, args: () => ({}) },
    tokens: { query: ListTokens, args: () => ({}) },
    playing: { query: PlayingNow, args: userArgs },
    listens: { query: RecentListens, args: userArgs },
    activity: { query: Activity, args: statsArgs },
    artists: { query: TopArtists, args: statsArgs },
    releases: { query: TopReleases, args: statsArgs },
    recordings: { query: TopRecordings, args: statsArgs },
  },
})

/** A dimmed placeholder while a stat loads, the value once it arrives. */
const statValue = <A>(result: AsyncResult.AsyncResult<A, unknown>, read: (value: A) => number) =>
  AsyncResult.isSuccess(result) ? formatCount(read(result.value)) : '—'

const header = MainDef.fragment((h) =>
  h.header.class(styles.header).children(
    h.div.class(styles.headerInner).children(
      h.span
        .class(styles.brand)
        .children(h.img.class(styles.logo).attrs({ src: '/kiku.svg', alt: '' }), 'Kiku'),
      AsyncResult.isSuccess(h.queries.owner) && [
        h.span.class(styles.slash).attr('aria-hidden', 'true').children('/'),
        h.span.class(styles.user).children(h.queries.owner.value.userName),
      ],
      AsyncResult.isSuccess(h.queries.playing) &&
        h.queries.playing.value.payload.listens.map((listen) =>
          h.div
            .key('playing')
            .class(styles.playing)
            .attr('title', 'Playing now')
            .children(
              h.span.class(styles.pulse).attr('aria-hidden', 'true'),
              h.span
                .class(styles.ellipsis)
                .children(
                  `${listen.track_metadata.track_name} · ${listen.track_metadata.artist_name}`,
                ),
            ),
        ),
    ),
  ),
)

const overview = MainDef.fragment((h, range: Range) => {
  const { activity, artists, releases, recordings } = h.queries
  const waiting = (result: { readonly waiting: boolean }) => (result.waiting ? styles.waiting : '')
  const cell = (...extra: ReadonlyArray<string>) => [styles.cell, ...extra].join(' ')
  return h.section.class([styles.frame, styles.cols3].join(' ')).children(
    h.div.class(cell(styles.hero, styles.vbs, waiting(activity))).children(
      h.div.class(styles.heroTop).children(
        h.h1.class(styles.label).children('Listens'),
        h.div
          .class(styles.segmented)
          .attr('role', 'group')
          .attr('aria-label', 'Range')
          .children(
            ranges.map(([value, label]) =>
              h.button
                .key(value)
                .class(styles.segment)
                .attr('type', 'button')
                .attr('aria-pressed', value === range ? 'true' : 'false')
                .on('click', Message.SelectedRange({ range: value }))
                .children(label),
            ),
          ),
      ),
      h.p
        .class(styles.big)
        .children(
          statValue(activity, (a) =>
            a.payload.listening_activity.reduce((n, b) => n + b.listen_count, 0),
          ),
        ),
    ),
    h.div.class(cell(styles.miku, styles.tinted, waiting(artists))).children(
      h.h2.class(styles.label).children('Totals'),
      h.dl.class(styles.facts).children(
        [
          ['Artists', statValue(artists, (a) => a.payload.total_artist_count)],
          ['Albums', statValue(releases, (a) => a.payload.total_release_count)],
          ['Tracks', statValue(recordings, (a) => a.payload.total_recording_count)],
        ].map(([name, value]) =>
          h.div
            .key(name!)
            .class(styles.fact)
            .children(
              h.dt.class(styles.factName).children(name!),
              h.dd.class(styles.factValue).children(value!),
            ),
        ),
      ),
      h.img.class(styles.mascot).attrs({ src: '/kiku.svg', alt: '' }),
    ),
    h.div.class(cell(styles.wide, styles.mmj, waiting(activity))).children(
      h.h2.class(styles.label).children('Activity'),
      AsyncResult.match(activity, {
        onInitial: () => h.div.class(styles.chart),
        onFailure: () => h.p.class(styles.alert).children('Could not load the activity.'),
        onSuccess: ({ value }) => ActivityChart(h, value.payload.listening_activity),
      }),
    ),
    h.div.class(cell(styles.leo, waiting(artists))).children(
      h.h2.class(styles.label).children('Top artists'),
      AsyncResult.match(artists, {
        onInitial: () => null,
        onFailure: () => h.p.class(styles.alert).children('Could not load the artists.'),
        onSuccess: ({ value }) =>
          RankedList(
            h,
            value.payload.artists.map((a) => ({
              name: a.artist_name,
              detail: null,
              count: a.listen_count,
            })),
          ),
      }),
    ),
    h.div.class(cell(styles.wxs, waiting(releases))).children(
      h.h2.class(styles.label).children('Top albums'),
      AsyncResult.match(releases, {
        onInitial: () => null,
        onFailure: () => h.p.class(styles.alert).children('Could not load the albums.'),
        onSuccess: ({ value }) =>
          RankedList(
            h,
            value.payload.releases.map((r) => ({
              name: r.release_name,
              detail: r.artist_name,
              count: r.listen_count,
              cover: r.cover_url,
            })),
          ),
      }),
    ),
    h.div.class(cell(styles.n25, waiting(recordings))).children(
      h.h2.class(styles.label).children('Top tracks'),
      AsyncResult.match(recordings, {
        onInitial: () => null,
        onFailure: () => h.p.class(styles.alert).children('Could not load the tracks.'),
        onSuccess: ({ value }) =>
          RankedList(
            h,
            value.payload.recordings.map((r) => ({
              name: r.track_name,
              detail: r.artist_name,
              count: r.listen_count,
              cover: r.cover_url,
            })),
          ),
      }),
    ),
  )
})

const recent = MainDef.fragment((h) =>
  h.section.class(styles.frame).children(
    h.div.class([styles.cell, styles.miku].join(' ')).children(
      h.h2.class(styles.label).children('Recent listens'),
      AsyncResult.match(h.queries.listens, {
        onInitial: () => null,
        onFailure: () => h.p.class(styles.alert).children('Could not load the listens.'),
        onSuccess: ({ value }) =>
          value.payload.listens.length === 0
            ? h.p.class(styles.muted).children('No listens yet.')
            : h.ul.class(styles.rows).children(
                value.payload.listens.map((listen) =>
                  h.li
                    .key(
                      `${listen.listened_at}:${listen.track_metadata.artist_name}:${listen.track_metadata.track_name}`,
                    )
                    .class(styles.row)
                    .children(
                      Cover(h, listen.track_metadata.cover_url),
                      h.div
                        .class(styles.grow)
                        .children(
                          h.p.class(styles.ellipsis).children(listen.track_metadata.track_name),
                          h.p
                            .class([styles.detail, styles.ellipsis].join(' '))
                            .children(listen.track_metadata.artist_name),
                        ),
                      h.p
                        .class([styles.album, styles.ellipsis].join(' '))
                        .children(listen.track_metadata.release_name ?? ''),
                      h.p.class(styles.count).children(formatWhen(listen.listened_at)),
                    ),
                ),
              ),
      }),
    ),
  ),
)

const settings = MainDef.fragment((h, model: typeof Model.Type) =>
  h.div.class([styles.frame, styles.cols2].join(' ')).children(
    h.section
      .class([styles.cell, styles.mmj].join(' '))
      .children(
        h.h2.class(styles.label).children('Scrobbler'),
        h.div
          .class(styles.field)
          .children(
            h.p.class(styles.label).children('ListenBrainz URL'),
            h.code
              .class(styles.code)
              .children(`${location.origin}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`),
          ),
        AsyncResult.isSuccess(h.queries.owner) &&
          h.div
            .class(styles.field)
            .children(
              h.p.class(styles.label).children('User name'),
              h.code.class(styles.code).children(h.queries.owner.value.userName),
            ),
      ),
    h.section.class([styles.cell, styles.vbs].join(' ')).children(
      h.h2.class(styles.label).children('Tokens'),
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
            .class(styles.primary)
            .attr('type', 'submit')
            .disabled(h.isRunning(CreateToken) || model.label.trim() === '')
            .children('Create'),
        ),
      model.created !== null &&
        h.div
          .attr('role', 'status')
          .class(styles.notice)
          .children(
            h.p.children(`Copy the token for ${model.created.label} now. Kiku shows it once.`),
            h.code.class(styles.code).children(model.created.token),
          ),
      model.error !== null && h.p.class(styles.alert).attr('role', 'alert').children(model.error),
      AsyncResult.match(h.queries.tokens, {
        onInitial: () => null,
        onFailure: () => h.p.class(styles.alert).children('Could not load the tokens.'),
        onSuccess: ({ value }) =>
          value.length === 0
            ? h.p.class(styles.muted).children('No tokens yet.')
            : h.ul.class(styles.rows).children(
                value.map((token) =>
                  h.li
                    .key(token.id)
                    .class(styles.row)
                    .children(
                      h.div
                        .class(styles.grow)
                        .children(
                          h.p.class(styles.ellipsis).children(token.label),
                          h.p
                            .class(styles.detail)
                            .children(
                              token.lastUsedAt === null
                                ? 'Never used'
                                : `Last used ${formatWhen(token.lastUsedAt)}`,
                            ),
                        ),
                      h.button
                        .class(styles.secondary)
                        .attr('type', 'button')
                        .attr('aria-label', `Revoke ${token.label}`)
                        .on('click', Message.ClickedRevoke({ id: token.id }))
                        .children('Revoke'),
                    ),
                ),
              ),
      }),
    ),
  ),
)

/** The owner's page: listening stats, recent listens, and scrobbler setup. */
export const Main = MainDef.make({
  init: () => ({ range: 'month' as const, label: '', created: null, error: null }),
  update: {
    SelectedRange: ($, { range }) => $.evolve({ range }),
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
    h.div
      .class(styles.shell)
      .children(
        header(h),
        h.main
          .class(styles.page)
          .children(
            AsyncResult.isFailure(h.queries.owner)
              ? h.p
                  .class(styles.alert)
                  .attr('role', 'alert')
                  .children('Sign in with Cloudflare Access as the owner.')
              : [overview(h, model.range), recent(h), settings(h, model)],
          ),
      ),
}).pipe(Component.provide(Layer.mergeAll(QueriesLive, CreateToken.layer, RevokeToken.layer)))
