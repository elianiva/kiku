import { Effect, Layer, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Head, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { LISTENBRAINZ_PATH, type ListenBrainz } from '@kiku/rpc'
import { ApiRpc } from '../platform/rpc.ts'
import {
  Activity,
  GetOwner,
  ListTokens,
  ListenTotal,
  PAGE_SIZE,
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
import {
  ActivityChart,
  Cover,
  Equalizer,
  RankedList,
  bucketLabel,
  classes,
  formatAgo,
  formatAverage,
  formatCount,
  formatWhen,
  styles,
} from './ui.ts'

export const Message = UiSchema.TaggedEnum({
  SelectedRange: { range: Range },
  UpdatedLabel: { label: Schema.String },
  SubmittedTokenForm: {},
  SucceededCreateToken: { label: Schema.String, token: Schema.String },
  FailedCommand: { reason: Schema.String },
  ClickedRevoke: { id: Schema.String },
  SucceededRevokeToken: {},
  ClickedOlder: { before: Schema.Int },
  ClickedNewer: {},
  ClickedLatest: {},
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

type OwnerQuery = {
  readonly owner: AsyncResult.AsyncResult<{ readonly userName: string }, unknown>
}

/** The page of recent listens the cursor stack points at. */
const listensArgs = ($: {
  readonly model: { readonly pages: ReadonlyArray<number> }
  readonly queries: OwnerQuery
}) =>
  AsyncResult.isSuccess($.queries.owner)
    ? {
        userName: $.queries.owner.value.userName,
        before: $.model.pages.at(-1) ?? null,
        count: PAGE_SIZE,
      }
    : undefined

/** The newest listen, for the last played cell, whatever page the table shows. */
const latestArgs = ($: { readonly queries: OwnerQuery }) =>
  AsyncResult.isSuccess($.queries.owner)
    ? { userName: $.queries.owner.value.userName, before: null, count: 1 }
    : undefined

const Model = Schema.Struct({
  range: Range,
  /** `max_ts` cursors of the pages before this one; empty on the newest page. */
  pages: Schema.Array(Schema.Int),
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
    listens: { query: RecentListens, args: listensArgs },
    latest: { query: RecentListens, args: latestArgs },
    total: { query: ListenTotal, args: userArgs },
    activity: { query: Activity, args: statsArgs },
    artists: { query: TopArtists, args: statsArgs },
    releases: { query: TopReleases, args: statsArgs },
    recordings: { query: TopRecordings, args: statsArgs },
  },
})

/** A dash while a stat loads, the value once it arrives. */
const statValue = <A>(result: AsyncResult.AsyncResult<A, unknown>, read: (value: A) => string) =>
  AsyncResult.isSuccess(result) ? read(result.value) : '—'

const nowSeconds = () => Math.floor(Date.now() / 1000)

type ActivityStats = ListenBrainz.ListeningActivity
const totalOf = (a: ActivityStats) =>
  a.payload.listening_activity.reduce((n, b) => n + b.listen_count, 0)
const daysOf = (a: ActivityStats) =>
  Math.max(1, Math.round((a.payload.to_ts - a.payload.from_ts) / 86400))
const peakOf = (a: ActivityStats) =>
  a.payload.listening_activity.reduce<
    ActivityStats['payload']['listening_activity'][number] | undefined
  >(
    (best, bucket) =>
      best === undefined || bucket.listen_count > best.listen_count ? bucket : best,
    undefined,
  )

const waiting = (result: { readonly waiting: boolean }) => result.waiting && styles.waiting

const header = MainDef.fragment((h, range: Range) =>
  h.header.class(styles.header).children(
    h.span
      .class(styles.brand)
      .children(h.img.class(styles.logo).attrs({ src: '/kiku.svg', alt: '' }), 'Kiku'),
    AsyncResult.isSuccess(h.queries.owner) && [
      h.span.class(styles.slash).attr('aria-hidden', 'true').children('/'),
      h.span.class(styles.user).children(h.queries.owner.value.userName),
    ],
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
)

const kpis = MainDef.fragment((h) => {
  const { activity, artists, releases, recordings } = h.queries
  const peak = AsyncResult.isSuccess(activity) ? peakOf(activity.value) : undefined
  const cells: ReadonlyArray<
    readonly [tone: string, label: string, value: string, note: string | null, wait: string | false]
  > = [
    [
      classes(styles.vbs, styles.filled),
      'Listens',
      statValue(activity, (a) => formatCount(totalOf(a))),
      null,
      waiting(activity),
    ],
    [
      styles.miku,
      'Per day',
      statValue(activity, (a) => formatAverage(totalOf(a) / daysOf(a))),
      null,
      waiting(activity),
    ],
    [
      styles.mmj,
      'Peak',
      peak === undefined ? '—' : formatCount(peak.listen_count),
      peak === undefined ? null : bucketLabel(peak),
      waiting(activity),
    ],
    [
      styles.leo,
      'Artists',
      statValue(artists, (a) => formatCount(a.payload.total_artist_count)),
      null,
      waiting(artists),
    ],
    [
      styles.wxs,
      'Albums',
      statValue(releases, (a) => formatCount(a.payload.total_release_count)),
      null,
      waiting(releases),
    ],
    [
      styles.n25,
      'Tracks',
      statValue(recordings, (a) => formatCount(a.payload.total_recording_count)),
      null,
      waiting(recordings),
    ],
  ]
  return cells.map(([tone, label, value, note, wait]) =>
    h.div
      .key(label)
      .class(classes(styles.cell, styles.kpi, tone, wait))
      .children(
        h.p.class(styles.label).children(label),
        h.p.class(styles.kpiValue).children(value),
        note !== null && h.p.class(styles.kpiNote).children(note),
      ),
  )
})

const activityCell = MainDef.fragment((h) =>
  h.section
    .class(classes(styles.cell, styles.chartCell, styles.mmj, waiting(h.queries.activity)))
    .children(
      h.div.class(styles.head).children(
        h.h2.class(styles.label).children('Activity'),
        AsyncResult.isSuccess(h.queries.activity) &&
          (() => {
            const buckets = h.queries.activity.value.payload.listening_activity
            const total = totalOf(h.queries.activity.value)
            const active = buckets.filter((bucket) => bucket.listen_count > 0).length
            return h.p
              .class(styles.summary)
              .children(
                h.span.children(
                  h.b.children(formatAverage(total / Math.max(1, buckets.length))),
                  ' avg',
                ),
                h.span.children(h.b.children(`${active}/${buckets.length}`), ' active'),
              )
          })(),
      ),
      AsyncResult.match(h.queries.activity, {
        onInitial: () => h.div.class(styles.chart),
        onFailure: () => h.p.class(styles.alert).children('Could not load the activity.'),
        onSuccess: ({ value }) => ActivityChart(h, value.payload.listening_activity),
      }),
    ),
)

const nowCell = MainDef.fragment((h) => {
  const playing = AsyncResult.isSuccess(h.queries.playing)
    ? h.queries.playing.value.payload.listens[0]
    : undefined
  const last = AsyncResult.isSuccess(h.queries.latest)
    ? h.queries.latest.value.payload.listens[0]
    : undefined
  const track = playing?.track_metadata ?? last?.track_metadata
  return h.section
    .class(classes(styles.cell, styles.nowCell, styles.miku, styles.filled))
    .children(
      h.div
        .class(styles.head)
        .children(
          h.h2.class(styles.label).children(playing !== undefined ? 'Playing now' : 'Last played'),
          playing !== undefined
            ? Equalizer(h)
            : last !== undefined &&
                h.span.class(styles.aside).children(formatAgo(last.listened_at, nowSeconds())),
        ),
      track === undefined
        ? h.p.class(styles.muted).children('No listens yet.')
        : h.div
            .class(styles.now)
            .children(
              Cover(h, track.cover_url, track.release_name ?? track.track_name, 'large'),
              h.div
                .class(styles.nowText)
                .children(
                  h.p.class(styles.nowTrack).children(track.track_name),
                  h.p.class(styles.muted).children(track.artist_name),
                  track.release_name !== null &&
                    h.p.class(styles.detail).children(track.release_name),
                ),
            ),
      h.img.class(styles.mascot).attrs({ src: '/kiku.svg', alt: '' }),
    )
})

const tops = MainDef.fragment((h) => {
  const { artists, releases, recordings } = h.queries
  return [
    h.section
      .key('artists')
      .class(classes(styles.cell, styles.third, styles.leo, waiting(artists)))
      .children(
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
    h.section
      .key('albums')
      .class(classes(styles.cell, styles.third, styles.wxs, waiting(releases)))
      .children(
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
    h.section
      .key('tracks')
      .class(classes(styles.cell, styles.third, styles.n25, waiting(recordings)))
      .children(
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
  ]
})

const pageDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })
const pageClock = new Intl.DateTimeFormat('en', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** `Dec 7, 15:55 → 22:07`, with the second day only when the page spans two. */
const pageSpan = (from: number, to: number) => {
  const [a, b] = [new Date(from * 1000), new Date(to * 1000)]
  const sameDay = pageDay.format(a) === pageDay.format(b)
  return `${pageTime.format(a)} → ${sameDay ? pageClock.format(b) : pageTime.format(b)}`
}

const pageTime = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Where the pager stands: the rows it shows, whether it can go older, and the cursor for it. */
type PagerState = Readonly<{
  page: number
  shown: number
  total: number | null
  hasOlder: boolean
  before: number
}>

/**
 * Newer and Older step one page; Latest jumps back to the first. The footer
 * copy links to the section, so after paging from the bottom the list starts
 * at the top of the screen again.
 */
const pager = MainDef.fragment((h, state: PagerState, place: 'head' | 'foot') => {
  const from = (state.page - 1) * PAGE_SIZE + 1
  const to = from + state.shown - 1
  const position = h.p
    .class(styles.position)
    .attr('aria-live', place === 'head' ? 'polite' : 'off')
    .children(
      state.shown === 0
        ? 'No listens'
        : [
            h.b.children(`${formatCount(from)}–${formatCount(to)}`),
            state.total === null ? '' : ` of ${formatCount(state.total)}`,
          ],
    )
  const button = (
    label: string,
    text: string | ReadonlyArray<string>,
    disabled: boolean,
    message: Message,
    icon: boolean,
  ) => {
    // A link cannot be disabled, so a control with nowhere to go stays a disabled button.
    const node =
      place === 'foot' && !disabled
        ? h.a.attr('href', '#recent-listens')
        : h.button.attr('type', 'button').disabled(disabled)
    return node
      .class(classes(styles.pageButton, icon && styles.iconButton))
      .attr('aria-label', label)
      .attr('title', label)
      .on('click', message)
      .children(...(typeof text === 'string' ? [text] : text).map((part) => h.span.children(part)))
  }
  const newer = button(
    'Newer listens',
    place === 'head' ? '‹' : ['‹', 'Newer'],
    state.page === 1,
    Message.ClickedNewer(),
    place === 'head',
  )
  const older = button(
    'Older listens',
    place === 'head' ? '›' : ['Older', '›'],
    !state.hasOlder,
    Message.ClickedOlder({ before: state.before }),
    place === 'head',
  )
  const latest =
    state.page > 2 &&
    button('Back to the latest listens', '«', false, Message.ClickedLatest(), true)
  return place === 'head'
    ? h.div
        .class(styles.pager)
        .children(position, h.div.class(styles.pagerGroup).children(latest, newer, older))
    : h.nav
        .class(styles.pagerFoot)
        .attr('aria-label', 'Recent listens pages')
        .children(
          h.div.class(styles.pagerGroup).children(latest, newer),
          position,
          h.div.class(styles.pagerGroup).children(older),
        )
})

const recent = MainDef.fragment((h, pages: ReadonlyArray<number>) => {
  const listens = AsyncResult.isSuccess(h.queries.listens)
    ? h.queries.listens.value.payload
    : undefined
  const first = listens?.listens[0]
  const last = listens?.listens.at(-1)
  const state: PagerState = {
    page: pages.length + 1,
    shown: listens?.listens.length ?? 0,
    total: AsyncResult.isSuccess(h.queries.total) ? h.queries.total.value.payload.count : null,
    // A full page whose last listen is not the oldest one has more after it.
    hasOlder:
      listens !== undefined &&
      last !== undefined &&
      listens.listens.length === PAGE_SIZE &&
      (listens.oldest_listen_ts === null || last.listened_at > listens.oldest_listen_ts),
    before: last?.listened_at ?? 0,
  }
  return h.section
    .attr('id', 'recent-listens')
    .class(classes(styles.cell, styles.recentCell, styles.vbs, waiting(h.queries.listens)))
    .children(
      h.div
        .class(styles.head)
        .children(
          h.div
            .class(styles.pager)
            .children(
              h.h2.class(styles.label).children('Recent listens'),
              first !== undefined &&
                last !== undefined &&
                h.span.class(styles.span).children(pageSpan(last.listened_at, first.listened_at)),
            ),
          pager(h, state, 'head'),
        ),
      AsyncResult.match(h.queries.listens, {
        onInitial: () => null,
        onFailure: () => h.p.class(styles.alert).children('Could not load the listens.'),
        onSuccess: ({ value }) =>
          value.payload.listens.length === 0
            ? h.p.class(styles.muted).children('No listens yet.')
            : h.ul.class(styles.table).children(
                value.payload.listens.map((listen) =>
                  h.li
                    .key(
                      `${listen.listened_at}:${listen.track_metadata.artist_name}:${listen.track_metadata.track_name}`,
                    )
                    .class(styles.row)
                    .attr(
                      'title',
                      [listen.track_metadata.release_name, formatWhen(listen.listened_at)]
                        .filter((part) => part !== null)
                        .join(' · '),
                    )
                    .children(
                      Cover(
                        h,
                        listen.track_metadata.cover_url,
                        listen.track_metadata.release_name ?? listen.track_metadata.track_name,
                      ),
                      h.div
                        .class(styles.grow)
                        .children(
                          h.p.class(styles.ellipsis).children(listen.track_metadata.track_name),
                          h.p
                            .class(classes(styles.detail, styles.ellipsis))
                            .children(listen.track_metadata.artist_name),
                        ),
                      h.p.class(styles.when).children(formatAgo(listen.listened_at, nowSeconds())),
                    ),
                ),
              ),
      }),
      state.shown > 0 && (state.page > 1 || state.hasOlder) && pager(h, state, 'foot'),
    )
})

const setup = MainDef.fragment((h, model: typeof Model.Type) =>
  h.section.class(classes(styles.cell, styles.setupCell, styles.mmj)).children(
    h.h2.class(styles.label).children('Scrobbler'),
    h.div
      .class(styles.field)
      .children(
        h.p.class(styles.detail).children('ListenBrainz URL'),
        h.code
          .class(styles.code)
          .children(`${location.origin}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`),
      ),
    AsyncResult.isSuccess(h.queries.owner) &&
      h.div
        .class(styles.field)
        .children(
          h.p.class(styles.detail).children('User name'),
          h.code.class(styles.code).children(h.queries.owner.value.userName),
        ),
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
          : h.ul.children(
              value.map((token) =>
                h.li
                  .key(token.id)
                  .class(styles.tokenRow)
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
)

/** The owner's page: listening stats, recent listens, and scrobbler setup. */
export const Main = MainDef.make({
  init: () => ({ range: 'month' as const, pages: [], label: '', created: null, error: null }),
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
    ClickedOlder: ($, { before }) => $.evolve({ pages: [...$.model.pages, before] }),
    ClickedNewer: ($) => $.evolve({ pages: $.model.pages.slice(0, -1) }),
    ClickedLatest: ($) => $.evolve({ pages: [] }),
  },
  head: () => [Head.title('Kiku')],
  view: (h, model) =>
    h.div
      .class(styles.shell)
      .children(
        header(h, model.range),
        h.main
          .class(styles.dash)
          .children(
            AsyncResult.isFailure(h.queries.owner)
              ? h.p
                  .class(classes(styles.cell, styles.alert))
                  .attr('role', 'alert')
                  .children('Sign in with Cloudflare Access as the owner.')
              : [
                  ...kpis(h),
                  activityCell(h),
                  nowCell(h),
                  ...tops(h),
                  recent(h, model.pages),
                  setup(h, model),
                ],
          ),
      ),
}).pipe(Component.provide(Layer.mergeAll(QueriesLive, CreateToken.layer, RevokeToken.layer)))
