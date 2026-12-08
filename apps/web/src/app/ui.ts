import type { ListenBrainz } from '@kiku/rpc'
import type { Html } from 'effect/ui/html'
import { css } from '#styled-system/css'

export const styles = {
  shell: css({ minH: '100vh', bg: 'paper' }),
  header: css({
    position: 'sticky',
    top: '0',
    zIndex: '1',
    h: '14',
    borderBottom: '1px solid {colors.line}',
    bg: 'rgb(253 247 248 / 85%)',
    backdropFilter: 'blur(8px)',
  }),
  headerInner: css({
    display: 'flex',
    alignItems: 'center',
    gap: '3',
    h: 'full',
    w: 'min(100% - 2rem, 72rem)',
    mx: 'auto',
  }),
  brand: css({
    display: 'flex',
    alignItems: 'center',
    gap: '2',
    fontSize: '1.15rem',
    fontWeight: 'bold',
    letterSpacing: '-0.02em',
  }),
  logo: css({ w: '8', h: '8' }),
  mascot: css({ alignSelf: 'flex-end', w: '20', h: '20', mt: 'auto', mb: '-2' }),
  slash: css({ color: 'accentSoft' }),
  user: css({ color: 'muted', fontFamily: 'mono', fontSize: '0.8rem' }),
  playing: css({
    display: 'flex',
    alignItems: 'center',
    gap: '2',
    ml: 'auto',
    maxW: '55%',
    color: 'muted',
    fontFamily: 'mono',
    fontSize: '0.75rem',
  }),
  pulse: css({
    flexShrink: '0',
    w: '1.5',
    h: '1.5',
    borderRadius: 'full',
    bg: 'miku',
    boxShadow: '0 0 0 3px {colors.mikuWash}',
  }),
  ellipsis: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
  page: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '8',
    w: 'min(100% - 2rem, 72rem)',
    mx: 'auto',
    py: '10',
  }),
  frame: css({
    display: 'grid',
    gap: '1px',
    border: '1px solid {colors.line}',
    bg: 'line',
  }),
  cols3: css({ gridTemplateColumns: { base: '1fr', md: 'repeat(3, minmax(0, 1fr))' } }),
  cols2: css({ gridTemplateColumns: { base: '1fr', md: 'minmax(0, 2fr) minmax(0, 3fr)' } }),
  cell: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '5',
    p: { base: '5', md: '6' },
    bg: 'sheet',
    minW: '0',
  }),
  wide: css({ gridColumn: { md: 'span 3' } }),
  hero: css({
    gridColumn: { md: 'span 2' },
    justifyContent: 'space-between',
    minH: { md: '17rem' },
  }),
  heroTop: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '3',
  }),
  big: css({
    fontSize: { base: '3.75rem', md: '6rem' },
    fontWeight: 'bold',
    letterSpacing: '-0.045em',
    lineHeight: '0.9',
    fontVariantNumeric: 'tabular-nums',
  }),
  label: css({
    color: 'var(--tone, {colors.muted})',
    fontFamily: 'mono',
    fontSize: '0.7rem',
    fontWeight: 'normal',
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
  }),
  segmented: css({ display: 'flex', gap: '1.5' }),
  segment: css({
    px: '2.5',
    h: '7',
    border: '1px solid {colors.line}',
    color: 'muted',
    fontFamily: 'mono',
    fontSize: '0.7rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    cursor: 'pointer',
    transition: 'background 120ms ease, color 120ms ease, border-color 120ms ease',
    _hover: { color: 'ink', borderColor: 'var(--tone)' },
    '&[aria-pressed=true], &[aria-pressed=true]:hover': {
      bg: 'var(--tone)',
      borderColor: 'var(--tone)',
      color: 'white',
    },
    _focusVisible: { outline: '2px solid', outlineColor: 'accent', outlineOffset: '2px' },
  }),
  facts: css({ display: 'flex', flexDirection: 'column', flex: '1', mt: 'auto' }),
  fact: css({
    display: 'flex',
    justifyContent: 'space-between',
    py: '2.5',
    borderTop: '1px dashed {colors.line}',
    fontFamily: 'mono',
    fontSize: '0.85rem',
    _first: { borderTop: 'none' },
  }),
  factName: css({ color: 'muted' }),
  factValue: css({ fontVariantNumeric: 'tabular-nums' }),
  waiting: css({ opacity: '0.5', transition: 'opacity 150ms ease' }),
  chart: css({ display: 'flex', alignItems: 'flex-end', gap: '2px', h: '44' }),
  column: css({
    display: 'flex',
    alignItems: 'flex-end',
    flex: '1',
    h: 'full',
    minW: '0',
    _hover: { '& > div': { bg: 'var(--tone)', opacity: '1' } },
  }),
  bar: css({
    w: 'full',
    minH: '2px',
    borderRadius: '3px 3px 0 0',
    bg: 'var(--tone)',
    opacity: '0.45',
  }),
  axis: css({
    display: 'flex',
    justifyContent: 'space-between',
    color: 'faint',
    fontFamily: 'mono',
    fontSize: '0.7rem',
  }),
  ranked: css({ display: 'flex', flexDirection: 'column', gap: '3.5' }),
  rankRow: css({ display: 'flex', alignItems: 'center', gap: '3', fontSize: '0.95rem' }),
  rank: css({ w: '4', color: 'var(--tone)', fontFamily: 'mono', fontSize: '0.7rem' }),
  rankName: css({ flex: '1', minW: '0' }),
  detail: css({ color: 'muted', fontSize: '0.8rem' }),
  count: css({
    color: 'muted',
    fontFamily: 'mono',
    fontSize: '0.75rem',
    fontVariantNumeric: 'tabular-nums',
  }),
  track: css({ mt: '1.5', h: '4px', borderRadius: 'full', bg: 'var(--wash)' }),
  fill: css({ h: 'full', borderRadius: 'full', bg: 'var(--tone)' }),
  cover: css({
    flexShrink: '0',
    w: '10',
    h: '10',
    borderRadius: '6px',
    bg: 'var(--wash)',
    boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 6%)',
    overflow: 'hidden',
    '& img': { w: 'full', h: 'full', objectFit: 'cover' },
  }),
  rows: css({ display: 'flex', flexDirection: 'column' }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    gap: '4',
    py: '3',
    borderTop: '1px dashed {colors.line}',
    fontSize: '0.95rem',
    _first: { borderTop: 'none', pt: '0' },
  }),
  grow: css({ flex: '1', minW: '0' }),
  album: css({
    display: { base: 'none', md: 'block' },
    w: '14rem',
    color: 'muted',
    fontSize: '0.85rem',
  }),
  field: css({ display: 'flex', flexDirection: 'column', gap: '2' }),
  code: css({
    px: '3',
    py: '2',
    border: '1px solid {colors.line}',
    bg: 'paper',
    fontFamily: 'mono',
    fontSize: '0.8rem',
    wordBreak: 'break-all',
  }),
  form: css({ display: 'flex', gap: '2' }),
  input: css({
    flex: '1',
    minW: '0',
    px: '3',
    h: '9',
    border: '1px solid {colors.line}',
    bg: 'white',
    fontSize: '0.9rem',
    _placeholder: { color: 'faint' },
    _focusVisible: { outline: 'none', borderColor: 'accent' },
  }),
  primary: css({
    px: '4',
    h: '9',
    bg: 'ink',
    color: 'white',
    fontFamily: 'mono',
    fontSize: '0.72rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    cursor: 'pointer',
    transition: 'background 120ms ease',
    _hover: { bg: 'var(--tone)' },
    _disabled: { bg: 'var(--wash)', color: 'faint', cursor: 'not-allowed' },
    _focusVisible: { outline: '2px solid', outlineColor: 'accent', outlineOffset: '2px' },
  }),
  secondary: css({
    px: '3',
    h: '8',
    border: '1px solid {colors.line}',
    color: 'muted',
    fontFamily: 'mono',
    fontSize: '0.7rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    cursor: 'pointer',
    _hover: { borderColor: 'var(--tone)', color: 'var(--tone)' },
    _focusVisible: { outline: '2px solid', outlineColor: 'accent', outlineOffset: '2px' },
  }),
  notice: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '2',
    p: '3',
    border: '1px solid var(--tone)',
    bg: 'var(--wash)',
    fontSize: '0.85rem',
  }),
  muted: css({ color: 'muted', fontSize: '0.9rem' }),
  // One Sekai unit color per cell. Labels, ranks, bars, and buttons inside use it.
  miku: css({ '--tone': '{colors.miku}', '--wash': '{colors.mikuWash}' }),
  // A gradient, not a background color, so it paints over the cell's own color.
  tinted: css({ backgroundImage: 'linear-gradient(var(--wash), var(--wash))' }),
  leo: css({ '--tone': '{colors.leo}', '--wash': '{colors.leoWash}' }),
  mmj: css({ '--tone': '{colors.mmj}', '--wash': '{colors.mmjWash}' }),
  vbs: css({ '--tone': '{colors.vbs}', '--wash': '{colors.vbsWash}' }),
  wxs: css({ '--tone': '{colors.wxs}', '--wash': '{colors.wxsWash}' }),
  n25: css({ '--tone': '{colors.n25}', '--wash': '{colors.n25Wash}' }),
  alert: css({ color: 'red', fontSize: '0.85rem' }),
}

const numbers = new Intl.NumberFormat('en')
export const formatCount = (count: number) => numbers.format(count)

const dateTime = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const formatWhen = (seconds: number) => dateTime.format(seconds * 1000)

const dayLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('en', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** `2026-12-03` → Dec 3, `2026-12` → Dec 2026. */
const bucketLabel = (
  bucket: ListenBrainz.ListeningActivity['payload']['listening_activity'][number],
) => (bucket.time_range.length === 7 ? monthLabel : dayLabel).format(bucket.from_ts * 1000)

/** Listens per bucket as bars, tallest at full height, with the first and last bucket named. */
export const ActivityChart = <M>(
  h: Html.H<M>,
  buckets: ListenBrainz.ListeningActivity['payload']['listening_activity'],
) => {
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.listen_count))
  const first = buckets[0]
  const last = buckets.at(-1)
  return h.div.class(css({ display: 'flex', flexDirection: 'column', gap: '2' })).children(
    h.div
      .class(styles.chart)
      .attr('role', 'img')
      .attr('aria-label', `Listens over time, up to ${formatCount(peak)} in one period`)
      .children(
        buckets.map((bucket) =>
          h.div
            .key(String(bucket.from_ts))
            .class(styles.column)
            .attr('title', `${bucketLabel(bucket)}: ${formatCount(bucket.listen_count)} listens`)
            .children(
              h.div.class(styles.bar).style({ height: `${(bucket.listen_count / peak) * 100}%` }),
            ),
        ),
      ),
    h.div
      .class(styles.axis)
      .children(
        h.span.children(first === undefined ? '' : bucketLabel(first)),
        h.span.children(last === undefined ? '' : bucketLabel(last)),
      ),
  )
}

/** Only URLs a browser can load. The owner's tools may store other schemes. */
const loadable = (url: string | null) =>
  url !== null && /^(https?:|data:image\/)/.test(url) ? url : null

/**
 * A release's cover, or a tile in the cell's color while there is none. The
 * empty `alt` keeps a missing Cover Art Archive image from showing an icon.
 */
export const Cover = <M>(h: Html.H<M>, url: string | null) => {
  const src = loadable(url)
  return h.div
    .class(styles.cover)
    .attr('aria-hidden', 'true')
    .children(src !== null && h.img.attrs({ src, alt: '', loading: 'lazy' }))
}

/** `cover` is left out for lists without covers, such as artists. */
export type RankedItem = Readonly<{
  name: string
  detail: string | null
  count: number
  cover?: string | null
}>

/** A top list: rank, name, count, and a bar scaled to the first entry. */
export const RankedList = <M>(h: Html.H<M>, items: ReadonlyArray<RankedItem>) => {
  const top = Math.max(1, items[0]?.count ?? 1)
  return items.length === 0
    ? h.p.class(styles.muted).children('No listens in this range.')
    : h.ol
        .class(styles.ranked)
        .children(
          items.map((item, index) =>
            h.li
              .key(`${index}:${item.name}`)
              .children(
                h.div
                  .class(styles.rankRow)
                  .children(
                    h.span.class(styles.rank).children(String(index + 1)),
                    item.cover !== undefined && Cover(h, item.cover),
                    h.div
                      .class(styles.rankName)
                      .children(
                        h.p.class(styles.ellipsis).attr('title', item.name).children(item.name),
                        item.detail !== null &&
                          h.p
                            .class([styles.detail, styles.ellipsis].join(' '))
                            .children(item.detail),
                        h.div
                          .class(styles.track)
                          .children(
                            h.div
                              .class(styles.fill)
                              .style({ width: `${(item.count / top) * 100}%` }),
                          ),
                      ),
                    h.span.class(styles.count).children(formatCount(item.count)),
                  ),
              ),
          ),
        )
}
