import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { OWNER } from '@kiku/domain/Owner'
import { LISTENBRAINZ_PATH } from '@kiku/domain/Paths'
import { knownCoverOf } from '@kiku/domain/Cover/KnownCover.view'
import { releaseIdOf } from '@kiku/domain/Cover/ReleaseCover.id'
import { coverUrl } from '@kiku/domain/Library/Track'
import { OWNER_PLAYER } from '@kiku/domain/Player/Player.id'
import { TokenId } from '@kiku/domain/Token/Token.id'
import { Effect, Layer, Option, Redacted, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Head, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { Kiku, newToken } from '../platform/kiku.ts'
import {
  ActivityChart,
  Cover,
  Equalizer,
  Placeholder,
  RankedList,
  bucketLabel,
  classes,
  formatAgo,
  formatAverage,
  formatCount,
  formatWhen,
  styles,
  type Bucket,
} from './ui.ts'

/** The ranges the page offers, as ListenBrainz names them. */
export const Range = Schema.Literals(['week', 'month', 'year', 'all_time'])
export type Range = typeof Range.Type

/** Listens per page of the recent listens table. */
export const PAGE_SIZE = 20
const TOP_COUNT = 10

/** The values the page offers to copy. */
export const Copyable = Schema.Literals(['url', 'user', 'token'])
export type Copyable = typeof Copyable.Type

export const Message = UiSchema.TaggedEnum({
  SelectedRange: { range: Range },
  UpdatedLabel: { label: Schema.String },
  SubmittedTokenForm: {},
  SucceededCreateToken: { label: Schema.String, token: Schema.String },
  FailedCommand: { reason: Schema.String },
  ClickedCopy: { what: Copyable, text: Schema.Redacted(Schema.String) },
  SucceededCopy: { what: Copyable },
  ExpiredCopied: { what: Copyable },
  ClickedRevoke: { tokenId: TokenId },
  CancelledRevoke: {},
  ConfirmedRevoke: { tokenId: TokenId },
  SucceededRevokeToken: {},
  ClickedOlder: { before: Schema.Int },
  ClickedNewer: {},
  ClickedLatest: {},
})
export type Message = typeof Message.Type

const SIGN_IN = 'Sign in with Cloudflare Access as the owner.'

/** What the page says when a call fails: only a missing sign-in needs the owner to act. */
const reasonOf = (error: { readonly _tag: string }, fallback: string) =>
  error._tag === 'NotSignedIn' ? SIGN_IN : fallback

/**
 * Issue a token. The browser makes the secret and sends only its hash, so the
 * secret leaves this page only when the owner copies it.
 */
export class CreateToken extends Command.Service<CreateToken>()('kiku/CreateToken', {
  args: { label: Schema.String },
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const kiku = yield* OwnerApi.Client
      return ({ label }) =>
        Effect.gen(function* () {
          const { tokenId, secret, hash } = yield* newToken
          yield* kiku.IssueToken({ tokenId, label, hash })
          return Message.SucceededCreateToken({ label, token: secret })
        }).pipe(
          Effect.catch((error) =>
            Effect.succeed(
              Message.FailedCommand({ reason: reasonOf(error, 'Could not create the token.') }),
            ),
          ),
        )
    }),
  )
}

/** Copy a value to the clipboard. The text is redacted because it can be a token. */
export class CopyText extends Command.Service<CopyText>()('kiku/CopyText', {
  args: { what: Copyable, text: Schema.Redacted(Schema.String) },
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ what, text }) =>
      Effect.tryPromise(() => navigator.clipboard.writeText(Redacted.value(text))).pipe(
        Effect.match({
          onSuccess: () => Message.SucceededCopy({ what }),
          onFailure: () =>
            Message.FailedCommand({ reason: 'Could not copy. Select the text and copy it.' }),
        }),
      ),
    ),
  )
}

/** Turns a Copy button's `Copied` back after a moment. */
export const expireCopied = Command.make(
  'kiku/ExpireCopied',
  { args: { what: Copyable } },
  ({ what }) => Effect.sleep('2 seconds').pipe(Effect.as(Message.ExpiredCopied({ what }))),
)

/** Revoke a token. Scrobblers that send it are refused from then on. */
export const revoke = (tokenId: TokenId) =>
  Kiku.RevokeToken.make({ input: { tokenId } }).pipe(
    Command.match({
      onSuccess: () => Message.SucceededRevokeToken(),
      onFailure: (failure) =>
        Message.FailedCommand({
          reason:
            failure._tag === 'Denied'
              ? reasonOf(failure.error, 'Could not revoke the token.')
              : 'Could not revoke the token.',
        }),
    }),
  )

export { styles }

const ranges: ReadonlyArray<readonly [Range, string]> = [
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['all_time', 'All time'],
]

const rankingArgs = ($: { readonly model: { readonly range: Range } }) => ({
  input: { range: $.model.range, count: TOP_COUNT, offset: 0 },
})

const Model = Schema.Struct({
  range: Range,
  /** `before` cursors of the pages before this one; empty on the newest page. */
  pages: Schema.Array(Schema.Int),
  label: Schema.String,
  created: Schema.NullOr(Schema.Struct({ label: Schema.String, token: Schema.String })),
  error: Schema.NullOr(Schema.String),
  /** The value whose Copy button says Copied. */
  copied: Schema.NullOr(Copyable),
  /** The token whose Revoke asks for a second click. */
  confirming: Schema.NullOr(TokenId),
})

const MainDef = Html.component({
  name: 'Main',
  props: Schema.Struct({}),
  model: Model,
  message: Message,
  queries: {
    profile: { query: Kiku.Profile, args: () => ({ input: {} }) },
    tokens: { query: Kiku.Tokens, args: () => ({ key: OWNER }) },
    playing: { query: Kiku.NowPlaying, args: () => ({ key: OWNER_PLAYER }) },
    // The playing track may not be in the library yet, so its cover comes from the model.
    playingCover: {
      query: Kiku.KnownCover,
      args: ($) => {
        const track = AsyncResult.isSuccess($.queries.playing)
          ? Option.getOrUndefined($.queries.playing.value.state)?.track
          : undefined
        return track?.releaseName == null
          ? undefined
          : { key: releaseIdOf({ artistName: track.artistName, releaseName: track.releaseName }) }
      },
    },
    listens: {
      query: Kiku.RecentListens,
      args: ($) => ({
        input: { before: $.model.pages.at(-1) ?? null, after: null, count: PAGE_SIZE },
      }),
    },
    // The newest listen, for the last played cell, whatever page the table shows.
    latest: {
      query: Kiku.RecentListens,
      args: () => ({ input: { before: null, after: null, count: 1 } }),
    },
    total: { query: Kiku.ListenTotals, args: () => ({ input: {} }) },
    activity: {
      query: Kiku.ListeningActivity,
      args: ($) => ({ input: { range: $.model.range } }),
    },
    artists: { query: Kiku.TopArtists, args: rankingArgs },
    releases: { query: Kiku.TopReleases, args: rankingArgs },
    recordings: { query: Kiku.TopRecordings, args: rankingArgs },
  },
})

/** A dash while a stat loads, the value once it arrives. */
const statValue = <A>(result: AsyncResult.AsyncResult<A, unknown>, read: (value: A) => string) =>
  AsyncResult.isSuccess(result) ? read(result.value) : '—'

const nowSeconds = () => Math.floor(Date.now() / 1000)
const isoOf = (seconds: number) => new Date(seconds * 1000).toISOString()

type Activity = Readonly<{ window: { from: number; to: number }; buckets: ReadonlyArray<Bucket> }>
const totalOf = (a: Activity) => a.buckets.reduce((n, b) => n + b.listenCount, 0)
const daysOf = (a: Activity) => Math.max(1, Math.round((a.window.to - a.window.from) / 86400))
const peakOf = (a: Activity) =>
  a.buckets.reduce<Bucket | undefined>(
    (best, bucket) => (best === undefined || bucket.listenCount > best.listenCount ? bucket : best),
    undefined,
  )

const waiting = (result: { readonly waiting: boolean }) => result.waiting && styles.waiting

const header = MainDef.fragment((h, range: Range) =>
  h.header.class(styles.header).children(
    h.span
      .class(styles.brand)
      .children(
        h.img.class(styles.logo).attrs({ src: '/kiku.svg', alt: '' }),
        h.span.class(styles.wordmark).children('Kiku'),
      ),
    AsyncResult.isSuccess(h.queries.profile) && [
      h.span.class(styles.slash).attr('aria-hidden', 'true').children('/'),
      h.span.class(styles.user).children(h.queries.profile.value.userName),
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
      peak === undefined ? '—' : formatCount(peak.listenCount),
      peak === undefined ? null : bucketLabel(peak),
      waiting(activity),
    ],
    [
      styles.leo,
      'Artists',
      statValue(artists, (a) => formatCount(a.ranked.total)),
      null,
      waiting(artists),
    ],
    [
      styles.wxs,
      'Albums',
      statValue(releases, (a) => formatCount(a.ranked.total)),
      null,
      waiting(releases),
    ],
    [
      styles.n25,
      'Tracks',
      statValue(recordings, (a) => formatCount(a.ranked.total)),
      null,
      waiting(recordings),
    ],
  ]
  return cells.map(([tone, label, value, note, wait]) =>
    h.div
      .key(label)
      .class(classes(styles.cell, styles.kpi, tone, wait))
      .children(
        h.p.class(styles.kpiLabel).children(label),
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
            const buckets = h.queries.activity.value.buckets
            const total = totalOf(h.queries.activity.value)
            const active = buckets.filter((bucket) => bucket.listenCount > 0).length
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
        onSuccess: ({ value }) => ActivityChart(h, value.buckets),
      }),
    ),
)

const nowCell = MainDef.fragment((h) => {
  // A track past its `until` has stopped.
  const playing = AsyncResult.isSuccess(h.queries.playing)
    ? (Option.getOrUndefined(
        Option.filter(h.queries.playing.value.state, (now) => now.until > nowSeconds()),
      )?.track ?? undefined)
    : undefined
  const last = AsyncResult.isSuccess(h.queries.latest)
    ? h.queries.latest.value.listens[0]
    : undefined
  const track = playing ?? last?.track
  const cover =
    playing !== undefined
      ? coverUrl(
          AsyncResult.isSuccess(h.queries.playingCover)
            ? knownCoverOf(Option.getOrNull(h.queries.playingCover.value.state))
            : null,
          playing.releaseMbid,
        )
      : last && coverUrl(last.knownCover, last.track.releaseMbid)
  return h.section.class(classes(styles.cell, styles.nowCell, styles.miku, styles.filled)).children(
    h.div.class(styles.head).children(
      h.h2.class(styles.label).children(playing !== undefined ? 'Playing now' : 'Last played'),
      playing !== undefined
        ? Equalizer(h)
        : last !== undefined &&
            h.time
              .class(styles.aside)
              .attrs({ datetime: isoOf(last.listenedAt), title: formatWhen(last.listenedAt) })
              .children(formatAgo(last.listenedAt, nowSeconds())),
    ),
    track === undefined
      ? h.p.class(styles.muted).children('No listens yet.')
      : h.div
          .class(styles.now)
          .children(
            Cover(h, cover ?? null, track.releaseName ?? track.trackName, 'large'),
            h.div
              .class(styles.nowText)
              .children(
                h.p.class(styles.nowTrack).children(track.trackName),
                h.p.class(styles.nowArtist).children(track.artistName),
                track.releaseName !== null && h.p.class(styles.detail).children(track.releaseName),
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
          onInitial: () => Placeholder(h, TOP_COUNT, styles.ranked),
          onFailure: () => h.p.class(styles.alert).children('Could not load the artists.'),
          onSuccess: ({ value }) =>
            RankedList(
              h,
              value.ranked.items.map((a) => ({
                name: a.artistName,
                detail: null,
                count: a.listenCount,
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
          onInitial: () => Placeholder(h, TOP_COUNT, styles.ranked),
          onFailure: () => h.p.class(styles.alert).children('Could not load the albums.'),
          onSuccess: ({ value }) =>
            RankedList(
              h,
              value.ranked.items.map((r) => ({
                name: r.releaseName,
                detail: r.artistName,
                count: r.listenCount,
                cover: coverUrl(r.knownCover, r.releaseMbid),
              })),
            ),
        }),
      ),
    h.section
      .key('tracks')
      .class(classes(styles.cell, styles.lastThird, styles.n25, waiting(recordings)))
      .children(
        h.h2.class(styles.label).children('Top tracks'),
        AsyncResult.match(recordings, {
          onInitial: () => Placeholder(h, TOP_COUNT, styles.ranked),
          onFailure: () => h.p.class(styles.alert).children('Could not load the tracks.'),
          onSuccess: ({ value }) =>
            RankedList(
              h,
              value.ranked.items.map((r) => ({
                name: r.trackName,
                detail: r.artistName,
                count: r.listenCount,
                cover: coverUrl(r.knownCover, r.releaseMbid),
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
    .class(classes(styles.position, place === 'foot' && styles.footPosition))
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
    ? h.queries.listens.value.listens
    : undefined
  const totals = AsyncResult.isSuccess(h.queries.total) ? h.queries.total.value : undefined
  const first = listens?.[0]
  const last = listens?.at(-1)
  const state: PagerState = {
    page: pages.length + 1,
    shown: listens?.length ?? 0,
    total: totals?.count ?? null,
    // A full page whose last listen is not the oldest one has more after it.
    hasOlder:
      listens !== undefined &&
      last !== undefined &&
      listens.length === PAGE_SIZE &&
      (totals?.oldest == null || last.listenedAt > totals.oldest),
    before: last?.listenedAt ?? 0,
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
                h.span.class(styles.span).children(pageSpan(last.listenedAt, first.listenedAt)),
            ),
          pager(h, state, 'head'),
        ),
      AsyncResult.match(h.queries.listens, {
        onInitial: () => Placeholder(h, PAGE_SIZE, styles.table),
        onFailure: () => h.p.class(styles.alert).children('Could not load the listens.'),
        onSuccess: ({ value }) =>
          value.listens.length === 0
            ? h.p.class(styles.muted).children('No listens yet.')
            : h.ul.class(styles.table).children(
                value.listens.map((listen) =>
                  h.li
                    .key(
                      `${listen.listenedAt}:${listen.track.artistName}:${listen.track.trackName}`,
                    )
                    .class(styles.row)
                    .attr(
                      'title',
                      [listen.track.releaseName, formatWhen(listen.listenedAt)]
                        .filter((part) => part !== null)
                        .join(' · '),
                    )
                    .children(
                      Cover(
                        h,
                        coverUrl(listen.knownCover, listen.track.releaseMbid),
                        listen.track.releaseName ?? listen.track.trackName,
                      ),
                      h.div
                        .class(styles.grow)
                        .children(
                          h.p.class(styles.ellipsis).children(listen.track.trackName),
                          h.p
                            .class(classes(styles.detail, styles.ellipsis))
                            .children(listen.track.artistName),
                        ),
                      h.time
                        .class(styles.when)
                        .attr('datetime', isoOf(listen.listenedAt))
                        .children(formatAgo(listen.listenedAt, nowSeconds())),
                    ),
                ),
              ),
      }),
      state.shown > 0 && (state.page > 1 || state.hasOlder) && pager(h, state, 'foot'),
    )
})

/** A value with a Copy button that says Copied for a moment after it works. */
const copyRow = MainDef.fragment((h, what: Copyable, text: string, copied: Copyable | null) =>
  h.div.class(styles.copyRow).children(
    h.code.class(styles.code).children(text),
    h.button
      .class(styles.secondary)
      .attr('type', 'button')
      .on('click', Message.ClickedCopy({ what, text: Redacted.make(text) }))
      .children(copied === what ? 'Copied' : 'Copy'),
  ),
)

const setup = MainDef.fragment((h, model: typeof Model.Type) => {
  const copied = model.copied
  return h.section.class(classes(styles.cell, styles.setupCell, styles.mmj)).children(
    h.h2.class(styles.label).children('Scrobbler'),
    h.div
      .class(styles.field)
      .children(
        h.p.class(styles.detail).children('ListenBrainz URL'),
        copyRow(h, 'url', `${location.origin}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`, copied),
      ),
    AsyncResult.isSuccess(h.queries.profile) &&
      h.div
        .class(styles.field)
        .children(
          h.p.class(styles.detail).children('User name'),
          copyRow(h, 'user', h.queries.profile.value.userName, copied),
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
          copyRow(h, 'token', model.created.token, copied),
        ),
    model.error !== null && h.p.class(styles.alert).attr('role', 'alert').children(model.error),
    AsyncResult.match(h.queries.tokens, {
      onInitial: () => null,
      // Access lets only the owner reach this page, so a refusal means the sign-in ended.
      onFailure: () => h.p.class(styles.alert).attr('role', 'alert').children(SIGN_IN),
      onSuccess: ({ value }) => {
        const tokens = Option.match(value.state, { onNone: () => [], onSome: (s) => s.tokens })
        return tokens.length === 0
          ? h.p.class(styles.muted).children('No tokens yet.')
          : h.ul.children(
              tokens.map((token) =>
                h.li
                  .key(token.tokenId)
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
                    model.confirming === token.tokenId
                      ? h.div.class(styles.actions).children(
                          h.button
                            .class(styles.secondary)
                            .attr('type', 'button')
                            .on('click', Message.CancelledRevoke())
                            .children('Cancel'),
                          h.button
                            .class(styles.danger)
                            .attr('type', 'button')
                            .attr('aria-label', `Revoke ${token.label} now`)
                            .disabled(h.isRunning(Kiku.RevokeToken))
                            .on('click', Message.ConfirmedRevoke({ tokenId: token.tokenId }))
                            .children('Revoke'),
                        )
                      : h.button
                          .class(styles.secondary)
                          .attr('type', 'button')
                          .attr('aria-label', `Revoke ${token.label}`)
                          .on('click', Message.ClickedRevoke({ tokenId: token.tokenId }))
                          .children('Revoke'),
                  ),
              ),
            )
      },
    }),
  )
})

/** The owner's page: listening stats, recent listens, and scrobbler setup. */
export const Main = MainDef.make({
  init: () => ({
    range: 'month' as const,
    pages: [],
    label: '',
    created: null,
    error: null,
    copied: null,
    confirming: null,
  }),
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
    ClickedCopy: ($, { what, text }) =>
      $.evolve({ error: null }).run(CopyText.make({ what, text })),
    SucceededCopy: ($, { what }) => $.evolve({ copied: what }).run(expireCopied.make({ what })),
    // A later copy owns the button now, so an older timer leaves it alone.
    ExpiredCopied: ($, { what }) =>
      $.model.copied === what ? $.evolve({ copied: null }) : $.model,
    ClickedRevoke: ($, { tokenId }) => $.evolve({ confirming: tokenId }),
    CancelledRevoke: ($) => $.evolve({ confirming: null }),
    ConfirmedRevoke: ($, { tokenId }) =>
      $.evolve({ error: null, created: null, confirming: null }).run(revoke(tokenId)),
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
            ...kpis(h),
            activityCell(h),
            nowCell(h),
            ...tops(h),
            recent(h, model.pages),
            setup(h, model),
          ),
      ),
}).pipe(Component.provide(Layer.mergeAll(Kiku.layer, CreateToken.layer, CopyText.layer)))
