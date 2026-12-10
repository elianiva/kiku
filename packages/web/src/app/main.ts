import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { OWNER } from '@kiku/domain/Owner'
import { LISTENBRAINZ_PATH } from '@kiku/domain/Paths'
import { knownCoverOf } from '@kiku/domain/Cover/KnownCover.view'
import { releaseIdOf } from '@kiku/domain/Cover/ReleaseCover.id'
import { releaseNameOf } from '@kiku/domain/Library/KnownTrack.view'
import { coverUrl } from '@kiku/domain/Library/Track'
import { trackIdOf } from '@kiku/domain/Library/TrackRelease.id'
import { OWNER_PLAYER } from '@kiku/domain/Player/Player.id'
import { TokenId } from '@kiku/domain/Token/Token.id'
import { Cause, Effect, Layer, Option, Redacted, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, Head, UiSchema, type View } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { Kiku, newToken } from '../platform/kiku.ts'
import {
  ActivityChart,
  Cover,
  Equalizer,
  Placeholder,
  RankedList,
  AlbumName,
  Shelf,
  Tracklist,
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
/** Listens in the list next to the playing track. */
const JUST_PLAYED = 5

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

const SIGN_IN = 'Cloudflare Access did not accept this sign-in.'

/** What the page says when a call fails: only a missing sign-in needs the owner to act. */
const reasonOf = (error: { readonly _tag: string }, fallback: string) =>
  error._tag === 'NotSignedIn' ? SIGN_IN : fallback

/** Whether a live read failed because the server refused the Access sign-in. */
const signedOut = (
  cause: Cause.Cause<{ readonly _tag: string; readonly error?: { readonly _tag: string } }>,
) =>
  Option.exists(
    Cause.findErrorOption(cause),
    (failure) => failure._tag === 'Denied' && failure.error?._tag === 'NotSignedIn',
  )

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
    // The playing track may not be in the library yet, so its cover comes from the model:
    // the owner's cover for the track, else the covers of its release.
    playingTrack: {
      query: Kiku.KnownTrack,
      args: ($) => {
        const track = AsyncResult.isSuccess($.queries.playing)
          ? Option.getOrUndefined($.queries.playing.value.state)?.track
          : undefined
        return track == null ? undefined : { key: trackIdOf(track) }
      },
    },
    playingCover: {
      query: Kiku.KnownCover,
      args: ($) => {
        const track = AsyncResult.isSuccess($.queries.playing)
          ? Option.getOrUndefined($.queries.playing.value.state)?.track
          : undefined
        if (track == null) return undefined
        const known = AsyncResult.isSuccess($.queries.playingTrack)
          ? Option.getOrNull($.queries.playingTrack.value.state)
          : null
        const releaseName = releaseNameOf(track, known)
        return releaseName === null
          ? undefined
          : { key: releaseIdOf({ artistName: track.artistName, releaseName }) }
      },
    },
    listens: {
      query: Kiku.RecentListens,
      args: ($) => ({
        input: { before: $.model.pages.at(-1) ?? null, after: null, count: PAGE_SIZE },
      }),
    },
    // The newest listens for the top of the page, whatever page the table shows: the last
    // played track when nothing plays, and the five before it.
    latest: {
      query: Kiku.RecentListens,
      args: () => ({ input: { before: null, after: null, count: JUST_PLAYED + 1 } }),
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
        h.span.class(styles.wordmark).children('Kiku', h.small.attr('lang', 'ja').children('聞く')),
      ),
    h.div
      .class(styles.segmented)
      .attr('role', 'group')
      .attr('aria-label', 'Range')
      .children(
        ranges.map(([value, label], index) =>
          h.button
            .key(value)
            .class(styles.segment)
            .attr('type', 'button')
            .attr('aria-pressed', value === range ? 'true' : 'false')
            .on('click', Message.SelectedRange({ range: value }))
            .children(
              h.span
                .attr('data-n', '')
                .attr('aria-hidden', 'true')
                .children(String(index + 1).padStart(2, '0')),
              label,
            ),
        ),
      ),
  ),
)

/** How a sentence names each range. */
const rangeWords: Record<Range, string> = {
  week: 'this week',
  month: 'this month',
  year: 'this year',
  all_time: 'since you started',
}

/** The playing track, or the last one, in a jewel case with its disc slid out. */
const hero = MainDef.fragment((h) => {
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
      ? ((AsyncResult.isSuccess(h.queries.playingTrack)
          ? Option.getOrNull(h.queries.playingTrack.value.state)?.coverUrl
          : null) ??
        coverUrl(
          AsyncResult.isSuccess(h.queries.playingCover)
            ? knownCoverOf(Option.getOrNull(h.queries.playingCover.value.state))
            : null,
          playing.releaseMbid,
        ))
      : last && coverUrl(last.knownCover, last.track.releaseMbid)
  // When nothing plays, the newest listen is the big one, so the list starts after it.
  const justPlayed = AsyncResult.isSuccess(h.queries.latest)
    ? h.queries.latest.value.listens.slice(playing !== undefined ? 0 : 1).slice(0, JUST_PLAYED)
    : undefined
  return h.section.class(classes(styles.hero, styles.vbs)).children(
    h.div.class(styles.nowBlock).children(
      h.div
        .class(styles.disc)
        .attr('aria-hidden', 'true')
        .children(
          h.div.class(classes(styles.cd, playing !== undefined && styles.spinning)),
          h.div
            .class(styles.case)
            .children(
              Cover(h, cover ?? null, track?.releaseName ?? track?.trackName ?? 'Kiku', 'fill'),
            ),
          // 再生中 is \u201cnow playing\u201d; 前回 is \u201clast time\u201d.
          h.div
            .class(styles.obiNow)
            .children(
              h.span.children(playing !== undefined ? '再生中' : '前回'),
              h.small.children(playing !== undefined ? 'NOW' : 'LAST'),
            ),
        ),
      h.div.class(styles.nowText).children(
        h.h1.class(styles.nowLabel).children(
          playing !== undefined ? [Equalizer(h), 'Playing now'] : 'Last played',
          playing === undefined &&
            last !== undefined &&
            h.time
              .class(styles.aside)
              .attrs({ datetime: isoOf(last.listenedAt), title: formatWhen(last.listenedAt) })
              .children(formatAgo(last.listenedAt, nowSeconds())),
        ),
        track === undefined
          ? h.p.class(styles.nowTrack).children('Nothing yet')
          : [
              h.p.class(styles.nowTrack).children(track.trackName),
              h.p
                .class(styles.nowArtist)
                .children(
                  track.artistName,
                  track.releaseName !== null &&
                    h.span.class(styles.nowAlbum).children(` · ${track.releaseName}`),
                ),
            ],
      ),
    ),
    h.div.class(classes(styles.justPlayed, styles.miku)).children(
      h.h2.class(styles.subhead).children('Just played'),
      justPlayed === undefined
        ? Placeholder(h, JUST_PLAYED, styles.ranked)
        : justPlayed.length === 0
          ? h.p.class(styles.muted).children('No listens yet.')
          : h.ol.class(styles.ranked).children(
              justPlayed.map((listen) =>
                h.li
                  .key(`${listen.listenedAt}:${listen.track.artistName}:${listen.track.trackName}`)
                  .class(styles.justRow)
                  .children(
                    Cover(
                      h,
                      coverUrl(listen.knownCover, listen.track.releaseMbid),
                      listen.track.releaseName ?? listen.track.trackName,
                    ),
                    h.div
                      .class(styles.grow)
                      .children(
                        h.p
                          .class(classes(styles.justTitle, styles.ellipsis))
                          .children(listen.track.trackName),
                        h.p
                          .class(classes(styles.detail, styles.ellipsis))
                          .children(listen.track.artistName),
                      ),
                    h.time
                      .class(styles.when)
                      .attrs({
                        datetime: isoOf(listen.listenedAt),
                        title: formatWhen(listen.listenedAt),
                      })
                      .children(formatAgo(listen.listenedAt, nowSeconds())),
                  ),
              ),
            ),
    ),
  )
})

/** How often a song started, in the largest unit that reads well. */
const cadenceOf = (perDay: number) =>
  perDay >= 1
    ? `one song every ${formatCount(Math.max(1, Math.round(1440 / perDay)))} min`
    : `one song every ${formatCount(Math.round(1 / perDay))} days`

/** A calendar page for the busiest day, or the busiest month. */
const peakPage = MainDef.fragment((h, peak: Bucket) => {
  const at = new Date(peak.from * 1000)
  const month = at.toLocaleString('en', { month: 'short', timeZone: 'UTC' })
  const daily = peak.label.length !== 7
  return h.div
    .class(styles.calendar)
    .attr('aria-hidden', 'true')
    .children(
      h.span.class(styles.calendarTop).children(daily ? month : String(at.getUTCFullYear())),
      h.span.class(styles.calendarDay).children(daily ? String(at.getUTCDate()) : month),
    )
})

/**
 * The spec sheet: six tiles in three columns, each a number with a small
 * picture of where it comes from.
 */
const specs = MainDef.fragment((h) => {
  const { activity, artists, releases, recordings } = h.queries
  const act = AsyncResult.isSuccess(activity) ? activity.value : undefined
  const total = act === undefined ? 0 : totalOf(act)
  const perDay = act === undefined ? 0 : total / daysOf(act)
  const peak = act === undefined ? undefined : peakOf(act)
  const topArtist = AsyncResult.isSuccess(artists) ? artists.value.ranked.items[0] : undefined
  const topReleases = AsyncResult.isSuccess(releases) ? releases.value.ranked.items.slice(0, 3) : []
  const topTrack = AsyncResult.isSuccess(recordings) ? recordings.value.ranked.items[0] : undefined
  const most = Math.max(1, ...(act?.buckets.map((b) => b.listenCount) ?? []))

  const tile = (
    tone: string,
    label: string,
    value: string,
    wait: string | false,
    figure: View.Children<Message, never>[number],
    note: View.Children<Message, never>[number] | View.Children<Message, never> = null,
  ) =>
    h.div
      .key(label)
      .class(classes(styles.spec, tone, wait))
      .children(
        h.div.children(
          h.p.class(styles.specValue).children(value),
          h.p.class(styles.specLabel).children(label),
        ),
        h.div.class(styles.specFigure).children(figure),
        note !== null && h.p.class(styles.specNote).children(note),
      )

  return h.div.class(styles.specs).children(
    tile(
      styles.vbs,
      'Listens',
      statValue(activity, () => formatCount(total)),
      waiting(activity),
      act !== undefined &&
        h.div
          .class(styles.sparkBars)
          .attr('aria-hidden', 'true')
          .children(
            act.buckets.map((b) =>
              h.span
                .key(b.label)
                .attr('data-peak', b === peak ? '' : undefined)
                .style({ height: `${Math.max(6, (b.listenCount / most) * 100)}%` }),
            ),
          ),
      act === undefined ? null : `in ${formatCount(daysOf(act))} days`,
    ),
    tile(
      styles.miku,
      'Per day',
      statValue(activity, () => formatAverage(perDay)),
      waiting(activity),
      act !== undefined &&
        perDay > 0 &&
        h.div
          .class(styles.dots)
          .attr('aria-hidden', 'true')
          .children(
            Array.from({ length: Math.min(120, Math.round(perDay)) }, (_, i) =>
              h.span.key(String(i)),
            ),
          ),
      act !== undefined && perDay > 0 ? cadenceOf(perDay) : null,
    ),
    tile(
      styles.mmj,
      'Peak',
      peak === undefined ? '—' : formatCount(peak.listenCount),
      waiting(activity),
      peak !== undefined && peakPage(h, peak),
      peak === undefined ? null : `on ${bucketLabel(peak)}`,
    ),
    tile(
      styles.leo,
      'Artists',
      statValue(artists, (a) => formatCount(a.ranked.total)),
      waiting(artists),
      topArtist !== undefined &&
        total > 0 &&
        h.div
          .class(styles.share)
          .attr('aria-hidden', 'true')
          .children(
            h.span.style({
              width: `${Math.min(100, (topArtist.listenCount / total) * 100)}%`,
            }),
          ),
      topArtist === undefined || total === 0
        ? null
        : [
            h.b.children(topArtist.artistName),
            ` · ${Math.round((topArtist.listenCount / total) * 100)}%`,
          ],
    ),
    tile(
      styles.wxs,
      'Albums',
      statValue(releases, (a) => formatCount(a.ranked.total)),
      waiting(releases),
      topReleases.length > 0 &&
        h.div.class(styles.fan).children(
          topReleases.map((r) =>
            h.div
              .key(`${r.artistName}\u0000${r.releaseName}`)
              .class(styles.fanCard)
              .attr('title', `${r.releaseName} · ${r.artistName}`)
              .children(Cover(h, coverUrl(r.knownCover, r.releaseMbid), r.releaseName, 'fill')),
          ),
        ),
      topReleases[0] === undefined
        ? null
        : h.b.children(AlbumName(h, topReleases[0].releaseName, topReleases[0].pageUrl)),
    ),
    tile(
      styles.n25,
      'Tracks',
      statValue(recordings, (a) => formatCount(a.ranked.total)),
      waiting(recordings),
      topTrack !== undefined &&
        h.span.class(styles.repeatCount).children(`×${formatCount(topTrack.listenCount)}`),
      topTrack === undefined ? null : h.b.children(topTrack.trackName),
    ),
  )
})

/** A section title over its huge, faded side code, with its caption as a sticker. */
const sectionHead = MainDef.fragment((h, side: string, title: string, caption: string) =>
  h.div
    .class(styles.titleGroup)
    .children(
      h.span.class(styles.side).attr('aria-hidden', 'true').children(side),
      h.div
        .class(styles.titleLine)
        .children(
          h.h2.class(styles.label).children(title),
          h.span.class(styles.caption).children(caption),
        ),
    ),
)

/** A few sentences written from the numbers, over the activity chart. */
const notes = MainDef.fragment((h, range: Range) => {
  const { activity, artists, recordings } = h.queries
  const sentences = (() => {
    if (!AsyncResult.isSuccess(activity)) return null
    const total = totalOf(activity.value)
    if (total === 0) return [`No listens ${rangeWords[range]}.`]
    const peak = peakOf(activity.value)
    const topArtist = AsyncResult.isSuccess(artists) ? artists.value.ranked.items[0] : undefined
    const topTrack = AsyncResult.isSuccess(recordings)
      ? recordings.value.ranked.items[0]
      : undefined
    return [
      `You pressed play `,
      h.b.children(`${formatCount(total)} times`),
      ` ${rangeWords[range]}. `,
      ...(topArtist === undefined
        ? []
        : [
            h.mark.children(topArtist.artistName),
            ` took ${Math.round((topArtist.listenCount / total) * 100)}% of it. `,
          ]),
      ...(peak === undefined
        ? []
        : [
            `The busiest ${peak.label.length === 7 ? 'month' : 'day'} was `,
            h.b.children(bucketLabel(peak)),
            `, with ${formatCount(peak.listenCount)} songs. `,
          ]),
      ...(topTrack === undefined
        ? []
        : [
            h.b.children(topTrack.trackName),
            ` came back ${formatCount(topTrack.listenCount)} times.`,
          ]),
    ]
  })()
  return h.section.class(classes(styles.section, styles.mmj, waiting(activity))).children(
    sectionHead(h, 'A1', 'Liner notes', rangeWords[range]),
    sentences === null
      ? Placeholder(h, 2, styles.ranked)
      : h.p.class(styles.prose).children(sentences),
    AsyncResult.match(activity, {
      onInitial: () => h.div.class(styles.chart),
      onFailure: () => h.p.class(styles.alert).children('Could not load the activity.'),
      onSuccess: ({ value }) => ActivityChart(h, value.buckets),
    }),
  )
})

/** Top artists as a chart and top tracks as a tracklist, side by side. */
const charts = MainDef.fragment((h, range: Range) => {
  const { artists, recordings } = h.queries
  return h.div.class(styles.split).children(
    h.section.class(classes(styles.section, styles.leo, waiting(artists))).children(
      sectionHead(h, 'A2', 'Top artists', rangeWords[range]),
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
    h.section.class(classes(styles.section, styles.n25, waiting(recordings))).children(
      sectionHead(h, 'A3', 'Tracklist', 'most played'),
      AsyncResult.match(recordings, {
        onInitial: () => Placeholder(h, TOP_COUNT, styles.ranked),
        onFailure: () => h.p.class(styles.alert).children('Could not load the tracks.'),
        onSuccess: ({ value }) =>
          Tracklist(
            h,
            value.ranked.items.map((r) => ({
              name: r.trackName,
              detail: r.artistName,
              count: r.listenCount,
            })),
          ),
      }),
    ),
  )
})

/** Top albums on a shelf of jewel cases. */
const shelf = MainDef.fragment((h, range: Range) =>
  h.section.class(classes(styles.section, styles.wxs, waiting(h.queries.releases))).children(
    sectionHead(h, 'A4', 'Top albums', rangeWords[range]),
    AsyncResult.match(h.queries.releases, {
      onInitial: () => Placeholder(h, 5, classes(styles.shelf, styles.square)),
      onFailure: () => h.p.class(styles.alert).children('Could not load the albums.'),
      onSuccess: ({ value }) =>
        Shelf(
          h,
          value.ranked.items.map((r) => ({
            name: r.releaseName,
            detail: r.artistName,
            count: r.listenCount,
            cover: coverUrl(r.knownCover, r.releaseMbid),
            page: r.pageUrl,
          })),
        ),
    }),
  ),
)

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
    .class(classes(styles.section, styles.recent, styles.vbs, waiting(h.queries.listens)))
    .children(
      h.div
        .class(styles.head)
        .children(
          sectionHead(
            h,
            'B1',
            'Recent listens',
            first !== undefined && last !== undefined
              ? pageSpan(last.listenedAt, first.listenedAt)
              : 'latest',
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

/**
 * An error, with the link that can fix it. Reload loads the page again. Sign in
 * again ends the Access session first, because a reload keeps a token Access
 * still accepts but the Worker refuses; Access then asks for a new sign-in and
 * returns to this page.
 */
const failure = MainDef.fragment((h, reason: string, fix: 'reload' | 'signIn' | null) =>
  h.div
    .class(styles.failure)
    .attr('role', 'alert')
    .children(
      h.p.class(styles.alert).children(reason),
      fix !== null &&
        h.a
          .class(classes(styles.primary, styles.reload))
          .attr(
            'href',
            fix === 'signIn'
              ? `/cdn-cgi/access/logout?returnTo=${encodeURIComponent(location.href)}`
              : // An empty href is this page's own URL.
                '',
          )
          .children(fix === 'signIn' ? 'Sign in again' : 'Reload'),
    ),
)

/** A value with a Copy button that says Copied for a moment after it works. */
const copyRow = MainDef.fragment((h, what: Copyable, text: string, copied: Copyable | null) =>
  h.div.class(styles.copyRow).children(
    h.code.class(styles.code).children(text),
    h.button
      .class(styles.primary)
      .attr('type', 'button')
      .on('click', Message.ClickedCopy({ what, text: Redacted.make(text) }))
      .children(copied === what ? 'Copied' : 'Copy'),
  ),
)

const setup = MainDef.fragment((h, model: typeof Model.Type) => {
  const copied = model.copied
  return h.section.class(classes(styles.section, styles.mmj)).children(
    sectionHead(h, 'B2', 'Scrobbler', 'ListenBrainz'),
    h.div.class(styles.setup).children(
      h.div
        .class(styles.card)
        .children(
          h.div
            .class(styles.field)
            .children(
              h.p.class(styles.detail).children('ListenBrainz URL'),
              copyRow(
                h,
                'url',
                `${location.origin}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`,
                copied,
              ),
            ),
          AsyncResult.isSuccess(h.queries.profile) &&
            h.div
              .class(styles.field)
              .children(
                h.p.class(styles.detail).children('User name'),
                copyRow(h, 'user', h.queries.profile.value.userName, copied),
              ),
        ),
      h.div.class(styles.card).children(
        h.h3.class(styles.subhead).children('Tokens'),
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
        model.error !== null && failure(h, model.error, model.error === SIGN_IN ? 'signIn' : null),
        AsyncResult.match(h.queries.tokens, {
          onInitial: () => null,
          onFailure: ({ cause }) =>
            signedOut(cause)
              ? failure(h, SIGN_IN, 'signIn')
              : failure(h, 'Could not load the tokens.', 'reload'),
          onSuccess: ({ value }) => {
            const tokens = Option.match(value.state, { onNone: () => [], onSome: (s) => s.tokens })
            return tokens.length === 0
              ? h.p.class(styles.muted).children('No tokens yet.')
              : h.ul.class(styles.tokens).children(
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
      ),
    ),
  )
})

/** The owner's page without its Layers, for Scenes: listening stats, recent listens, and scrobbler setup. */
export const MainNoDeps = MainDef.make({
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
          .class(styles.page)
          .children(
            hero(h),
            specs(h),
            notes(h, model.range),
            charts(h, model.range),
            shelf(h, model.range),
            recent(h, model.pages),
            setup(h, model),
            h.footer
              .class(styles.colophon)
              .children(
                h.span.children('KIKU 聞く · LISTENBRAINZ COMPATIBLE'),
                h.span.children('END OF SIDE B'),
              ),
          ),
      ),
})

/** The owner's page with the services its Commands and queries use. */
export const Main = MainNoDeps.pipe(
  Component.provide(Layer.mergeAll(Kiku.layer, CreateToken.layer, CopyText.layer)),
)
