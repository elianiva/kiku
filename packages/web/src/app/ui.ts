import type { Bucket as RangeBucket } from '@kiku/domain/Library/Range'
import type { Html } from 'effect/ui/html'
import { css } from '#styled-system/css'

const focus = { outline: '2px solid', outlineColor: 'var(--tone)', outlineOffset: '2px' }

const mono = { fontFamily: 'mono', fontVariantNumeric: 'tabular-nums' } as const

export const styles = {
  shell: css({ minH: '100vh', bg: 'paper', '--tone': '{colors.vbsTone}' }),
  header: css({
    position: 'sticky',
    top: '0',
    zIndex: '2',
    display: 'flex',
    alignItems: 'center',
    gap: '3',
    h: '14',
    px: { base: '4', lg: '6' },
    borderBottom: '1px solid {colors.line}',
    bg: 'rgb(255 251 252 / 88%)',
    backdropFilter: 'blur(10px)',
  }),
  brand: css({
    display: 'flex',
    alignItems: 'center',
    gap: '2',
    fontSize: '1.1rem',
    fontWeight: 'bold',
    letterSpacing: '-0.02em',
  }),
  logo: css({ w: '8', h: '8', animation: 'bob 3s ease-in-out infinite' }),
  slash: css({ display: { base: 'none', sm: 'inline' }, color: 'vbsSoft' }),
  user: css({
    ...mono,
    display: { base: 'none', sm: 'inline' },
    color: 'muted',
    fontSize: '0.8rem',
  }),
  ellipsis: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),

  segmented: css({
    display: 'flex',
    gap: '0.5',
    ml: 'auto',
    p: '0.5',
    borderRadius: 'full',
    bg: 'vbsWash',
  }),
  segment: css({
    px: { base: '2.5', sm: '3.5' },
    h: '7',
    borderRadius: 'full',
    color: 'muted',
    fontSize: '0.8rem',
    fontWeight: 'medium',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    transition: 'background 120ms ease, color 120ms ease',
    _hover: { color: 'vbsTone' },
    '&[aria-pressed=true], &[aria-pressed=true]:hover': {
      bg: 'white',
      color: 'vbsTone',
      boxShadow: '0 1px 2px rgb(224 17 95 / 18%)',
    },
    _focusVisible: focus,
  }),

  // The dashboard: one grid, edge to edge, with hairlines between its cells.
  dash: css({
    display: 'grid',
    gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
    gap: '1px',
    bg: 'line',
    borderBottom: '1px solid {colors.line}',
  }),
  cell: css({
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: '3',
    gridColumn: 'span 12',
    p: { base: '4', lg: '5' },
    bg: 'var(--cell, {colors.paper})',
    minW: '0',
  }),
  kpi: css({ gridColumn: { base: 'span 6', md: 'span 4', xl: 'span 2' }, gap: '1' }),
  chartCell: css({ gridColumn: { lg: 'span 8' } }),
  nowCell: css({ gridColumn: { lg: 'span 4' } }),
  third: css({ gridColumn: { md: 'span 6', lg: 'span 4' } }),
  // The footer pager links here; the margin keeps the title clear of the sticky header.
  recentCell: css({ gridColumn: { lg: 'span 8' }, scrollMarginTop: '16' }),
  setupCell: css({ gridColumn: { lg: 'span 4' }, gap: '4' }),
  filled: css({ '--cell': 'var(--wash)' }),
  waiting: css({ opacity: '0.55', transition: 'opacity 150ms ease' }),

  // One Sekai unit color per cell. Labels, ranks, bars, and fills inside use it.
  miku: css({
    '--tone': '{colors.mikuTone}',
    '--soft': '{colors.mikuSoft}',
    '--wash': '{colors.mikuWash}',
  }),
  leo: css({
    '--tone': '{colors.leoTone}',
    '--soft': '{colors.leoSoft}',
    '--wash': '{colors.leoWash}',
  }),
  mmj: css({
    '--tone': '{colors.mmjTone}',
    '--soft': '{colors.mmjSoft}',
    '--wash': '{colors.mmjWash}',
  }),
  vbs: css({
    '--tone': '{colors.vbsTone}',
    '--soft': '{colors.vbsSoft}',
    '--wash': '{colors.vbsWash}',
  }),
  wxs: css({
    '--tone': '{colors.wxsTone}',
    '--soft': '{colors.wxsSoft}',
    '--wash': '{colors.wxsWash}',
  }),
  n25: css({
    '--tone': '{colors.n25Tone}',
    '--soft': '{colors.n25Soft}',
    '--wash': '{colors.n25Wash}',
  }),

  head: css({ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '3' }),
  label: css({
    ...mono,
    color: 'var(--tone)',
    fontSize: '0.68rem',
    fontWeight: 'medium',
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
  }),
  aside: css({ ...mono, color: 'faint', fontSize: '0.7rem' }),
  kpiValue: css({
    fontSize: { base: '1.6rem', lg: '1.9rem' },
    fontWeight: 'bold',
    letterSpacing: '-0.035em',
    lineHeight: '1.1',
    fontVariantNumeric: 'tabular-nums',
  }),
  kpiNote: css({ color: 'muted', fontSize: '0.78rem' }),

  chart: css({
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-end',
    gap: '3px',
    h: '48',
    mt: '4',
  }),
  column: css({
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-end',
    flex: '1',
    h: 'full',
    minW: '0',
    cursor: 'default',
    _hover: {
      '& > [data-bar]': { bg: 'var(--tone)' },
      '& > [data-tip]': { opacity: '1', transform: 'translateY(-6px)' },
    },
  }),
  tip: css({
    position: 'absolute',
    zIndex: '1',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5',
    px: '2.5',
    py: '1.5',
    borderRadius: '8px',
    bg: 'ink',
    color: 'white',
    fontSize: '0.75rem',
    whiteSpace: 'nowrap',
    opacity: '0',
    pointerEvents: 'none',
    transition: 'opacity 100ms ease, transform 100ms ease',
    '& b': { fontFamily: 'mono', fontWeight: 'medium', fontVariantNumeric: 'tabular-nums' },
  }),
  gridline: css({
    position: 'absolute',
    insetX: '0',
    borderTop: '1px solid {colors.line}',
    pointerEvents: 'none',
  }),
  gridLabel: css({
    ...mono,
    position: 'absolute',
    zIndex: '1',
    right: '0',
    bottom: '1',
    px: '1',
    color: 'faint',
    fontSize: '0.62rem',
    bg: 'var(--cell, {colors.paper})',
  }),
  summary: css({
    ...mono,
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4',
    color: 'muted',
    fontSize: '0.72rem',
    '& b': { color: 'ink', fontWeight: 'medium' },
  }),
  bar: css({
    w: 'full',
    minH: '3px',
    borderRadius: '4px 4px 1px 1px',
    bg: 'var(--soft)',
    transition: 'background 100ms ease',
  }),
  average: css({
    position: 'absolute',
    insetX: '0',
    borderTop: '1.5px dashed var(--tone)',
    opacity: '0.5',
    pointerEvents: 'none',
  }),
  axis: css({
    ...mono,
    display: 'flex',
    justifyContent: 'space-between',
    color: 'faint',
    fontSize: '0.68rem',
  }),

  now: css({ display: 'flex', alignItems: 'center', gap: '4', flex: '1' }),
  nowText: css({ display: 'flex', flexDirection: 'column', gap: '1', minW: '0' }),
  nowTrack: css({
    fontSize: '1.15rem',
    fontWeight: 'bold',
    letterSpacing: '-0.01em',
    lineHeight: '1.25',
  }),
  eq: css({ display: 'flex', alignItems: 'flex-end', gap: '2px', h: '3' }),
  eqBar: css({
    w: '3px',
    h: 'full',
    borderRadius: 'full',
    bg: 'var(--tone)',
    transformOrigin: 'bottom',
    animation: 'eq 900ms ease-in-out infinite',
    _motionReduce: { animation: 'none' },
  }),
  mascot: css({
    display: { base: 'none', md: 'block' },
    position: 'absolute',
    right: '4',
    bottom: '3',
    w: '16',
    h: '16',
    animation: 'bob 3s ease-in-out infinite',
    _motionReduce: { animation: 'none' },
  }),

  ranked: css({ display: 'flex', flexDirection: 'column', gap: '1.5' }),
  rankRow: css({
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: '3',
    minH: '11',
    py: '2',
    px: '2.5',
    fontSize: '0.85rem',
  }),
  rankFill: css({
    position: 'absolute',
    insetY: '0',
    left: '0',
    borderRadius: '8px',
    bg: 'var(--wash)',
  }),
  above: css({ position: 'relative' }),
  rank: css({ ...mono, position: 'relative', w: '4', color: 'var(--tone)', fontSize: '0.7rem' }),
  rankName: css({ position: 'relative', flex: '1', minW: '0', lineHeight: '1.25' }),
  detail: css({ color: 'muted', fontSize: '0.75rem' }),
  count: css({ ...mono, position: 'relative', color: 'muted', fontSize: '0.72rem' }),

  cover: css({
    position: 'relative',
    flexShrink: '0',
    display: 'grid',
    placeItems: 'center',
    overflow: 'hidden',
    bg: 'var(--soft)',
    color: 'white',
    fontWeight: 'bold',
    '& img': { position: 'absolute', inset: '0', w: 'full', h: 'full', objectFit: 'cover' },
  }),
  coverSmall: css({ w: '7', h: '7', borderRadius: '5px', fontSize: '0.75rem' }),
  coverLarge: css({
    w: { base: '24', lg: '28' },
    h: { base: '24', lg: '28' },
    borderRadius: '12px',
    fontSize: '2.5rem',
    boxShadow: '0 6px 18px -6px var(--soft)',
  }),

  table: css({
    display: 'grid',
    gridTemplateColumns: { base: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
    gridAutoFlow: { md: 'column' },
    gridTemplateRows: { md: 'repeat(10, auto)' },
    columnGap: '6',
  }),
  row: css({
    display: 'grid',
    gridTemplateColumns: '1.75rem minmax(0, 1fr) 3rem',
    alignItems: 'center',
    gap: '3',
    py: '2',
    px: '1.5',
    mx: '-1.5',
    borderRadius: '6px',
    borderBottom: '1px dashed {colors.line}',
    fontSize: '0.85rem',
    transition: 'background 100ms ease',
    _hover: { bg: 'var(--wash)' },
  }),
  pager: css({ display: 'flex', alignItems: 'center', gap: '2' }),
  pagerFoot: css({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '3',
    pt: '1',
  }),
  pagerGroup: css({
    display: 'flex',
    alignItems: 'center',
    gap: '0.5',
    p: '0.5',
    borderRadius: 'full',
    bg: 'var(--wash)',
  }),
  pageButton: css({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '1.5',
    px: '3',
    h: '8',
    borderRadius: 'full',
    color: 'var(--tone)',
    fontSize: '0.8rem',
    fontWeight: 'medium',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    transition: 'background 120ms ease, box-shadow 120ms ease',
    _hover: { bg: 'white', boxShadow: '0 1px 2px rgb(0 0 0 / 8%)' },
    _disabled: {
      color: 'faint',
      cursor: 'default',
      _hover: { bg: 'transparent', boxShadow: 'none' },
    },
    _focusVisible: focus,
  }),
  iconButton: css({ px: '0', w: '8', justifyContent: 'center', fontSize: '1rem' }),
  position: css({
    ...mono,
    color: 'muted',
    fontSize: '0.75rem',
    whiteSpace: 'nowrap',
    '& b': { color: 'ink', fontWeight: 'medium' },
  }),
  span: css({
    ...mono,
    display: { base: 'none', sm: 'inline' },
    color: 'faint',
    fontSize: '0.72rem',
  }),
  album: css({ display: { base: 'none', md: 'block' }, color: 'muted', fontSize: '0.8rem' }),
  when: css({ ...mono, color: 'faint', fontSize: '0.72rem', textAlign: 'right' }),

  field: css({ display: 'flex', flexDirection: 'column', gap: '1.5' }),
  code: css({
    ...mono,
    px: '2.5',
    py: '1.5',
    borderRadius: '6px',
    bg: 'var(--wash)',
    fontSize: '0.75rem',
    wordBreak: 'break-all',
  }),
  form: css({ display: 'flex', gap: '2' }),
  input: css({
    flex: '1',
    minW: '0',
    px: '3',
    h: '8',
    border: '1px solid {colors.line}',
    borderRadius: '8px',
    bg: 'white',
    fontSize: '0.85rem',
    _placeholder: { color: 'faint' },
    _focusVisible: {
      outline: 'none',
      borderColor: 'var(--tone)',
      boxShadow: '0 0 0 3px var(--wash)',
    },
  }),
  primary: css({
    px: '3.5',
    h: '8',
    borderRadius: '8px',
    bg: 'var(--tone)',
    color: 'white',
    fontSize: '0.8rem',
    fontWeight: 'medium',
    cursor: 'pointer',
    _hover: { filter: 'brightness(1.08)' },
    _disabled: { bg: 'var(--wash)', color: 'faint', cursor: 'not-allowed' },
    _focusVisible: focus,
  }),
  tokenRow: css({
    display: 'flex',
    alignItems: 'center',
    gap: '3',
    py: '2.5',
    borderTop: '1px dashed {colors.line}',
    fontSize: '0.85rem',
  }),
  grow: css({ flex: '1', minW: '0' }),
  secondary: css({
    px: '2.5',
    h: '7',
    borderRadius: '6px',
    color: 'muted',
    fontSize: '0.75rem',
    cursor: 'pointer',
    _hover: { bg: 'var(--wash)', color: 'var(--tone)' },
    _disabled: {
      opacity: '0.4',
      cursor: 'not-allowed',
      _hover: { bg: 'transparent', color: 'muted' },
    },
    _focusVisible: focus,
  }),
  notice: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '2',
    p: '3',
    borderRadius: '8px',
    bg: 'var(--wash)',
    fontSize: '0.8rem',
  }),
  muted: css({ color: 'muted', fontSize: '0.85rem' }),
  alert: css({ color: 'red', fontSize: '0.85rem' }),
}

export const classes = (...names: ReadonlyArray<string | false>) =>
  names.filter((name) => name !== false && name !== '').join(' ')

const numbers = new Intl.NumberFormat('en')
export const formatCount = (count: number) => numbers.format(count)

const oneDecimal = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
export const formatAverage = (value: number) => oneDecimal.format(value)

const dateTime = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const formatWhen = (seconds: number) => dateTime.format(seconds * 1000)

const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

/** `4m`, `3h`, then the date. */
export const formatAgo = (seconds: number, now: number) => {
  const minutes = Math.max(0, Math.floor((now - seconds) / 60))
  if (minutes < 60) return `${minutes}m`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`
  return shortDate.format(seconds * 1000)
}

/** One bar of the activity chart. */
export type Bucket = RangeBucket & Readonly<{ listenCount: number }>

const dayLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('en', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** `2026-12-03` → Dec 3, `2026-12` → Dec 2026. */
export const bucketLabel = (bucket: Bucket) =>
  (bucket.label.length === 7 ? monthLabel : dayLabel).format(bucket.from * 1000)

/** Only URLs a browser can load. The owner's tools may store other schemes. */
const loadable = (url: string | null) =>
  url !== null && /^(https?:|data:image\/)/.test(url) ? url : null

/** The first character of a name, for a cover tile. */
const initialOf = (name: string) => {
  const point = name.trim().codePointAt(0)
  return point === undefined ? '' : String.fromCodePoint(point).toUpperCase()
}

/**
 * A release's cover over a tile with its first letter, so a missing image
 * leaves the tile. The empty `alt` keeps a broken image from showing an icon.
 */
export const Cover = <M>(
  h: Html.H<M>,
  url: string | null,
  name: string,
  size: 'small' | 'large' = 'small',
) => {
  const src = loadable(url)
  return h.div
    .class(classes(styles.cover, size === 'small' ? styles.coverSmall : styles.coverLarge))
    .attr('aria-hidden', 'true')
    .children(initialOf(name), src !== null && h.img.attrs({ src, alt: '', loading: 'lazy' }))
}

/** Three bars that bounce while a track plays. */
export const Equalizer = <M>(h: Html.H<M>) =>
  h.span
    .class(styles.eq)
    .attr('aria-hidden', 'true')
    .children(
      ['0ms', '-300ms', '-600ms'].map((delay) =>
        h.span.key(delay).class(styles.eqBar).style({ animationDelay: delay }),
      ),
    )

/** Where a bar's tooltip sits, so the first and last bars keep it inside the chart. */
const tipPlace = (index: number, length: number) =>
  index < 3
    ? { left: '0' }
    : index >= length - 3
      ? { right: '0' }
      : { left: '50%', marginLeft: '-3.5rem' }

/**
 * Listens per bucket as bars, with gridlines at the peak and half of it, a
 * dashed line at the average, and a tooltip per bar with its share of the range.
 */
export const ActivityChart = <M>(h: Html.H<M>, buckets: ReadonlyArray<Bucket>) => {
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.listenCount))
  const total = buckets.reduce((sum, bucket) => sum + bucket.listenCount, 0)
  const average = total / Math.max(1, buckets.length)
  const middle = buckets[Math.floor(buckets.length / 2)]
  return h.div.class(css({ display: 'flex', flexDirection: 'column', gap: '2' })).children(
    h.div
      .class(styles.chart)
      .attr('role', 'img')
      .attr('aria-label', `Listens over time, up to ${formatCount(peak)} in one period`)
      .children(
        [1, 0.5].map((share) =>
          h.div
            .key(`grid-${share}`)
            .class(styles.gridline)
            .style({ bottom: `${share * 100}%` })
            .children(
              h.span.class(styles.gridLabel).children(formatCount(Math.round(peak * share))),
            ),
        ),
        buckets.map((bucket, index) => {
          const height = (bucket.listenCount / peak) * 100
          return h.div
            .key(String(bucket.from))
            .class(styles.column)
            .children(
              h.div
                .class(styles.bar)
                .attr('data-bar', '')
                .style({ height: `${height}%` }),
              h.div
                .class(styles.tip)
                .attr('data-tip', '')
                .attr('aria-hidden', 'true')
                .style({ bottom: `${height}%`, ...tipPlace(index, buckets.length) })
                .children(
                  h.span.children(bucketLabel(bucket)),
                  h.span.children(
                    h.b.children(formatCount(bucket.listenCount)),
                    ` listens · ${total === 0 ? 0 : Math.round((bucket.listenCount / total) * 100)}%`,
                  ),
                ),
            )
        }),
        h.div.class(styles.average).style({ bottom: `${(average / peak) * 100}%` }),
      ),
    h.div
      .class(styles.axis)
      .children(
        [buckets[0], middle, buckets.at(-1)].map((bucket, index) =>
          h.span.key(String(index)).children(bucket === undefined ? '' : bucketLabel(bucket)),
        ),
      ),
  )
}

/** `cover` is left out for lists without covers, such as artists. */
export type RankedItem = Readonly<{
  name: string
  detail: string | null
  count: number
  cover?: string | null
}>

/** A top list. Each row's tinted fill is its count against the first row's. */
export const RankedList = <M>(h: Html.H<M>, items: ReadonlyArray<RankedItem>) => {
  const top = Math.max(1, items[0]?.count ?? 1)
  return items.length === 0
    ? h.p.class(styles.muted).children('No listens in this range.')
    : h.ol.class(styles.ranked).children(
        items.map((item, index) =>
          h.li
            .key(`${index}:${item.name}:${item.detail ?? ''}`)
            .class(styles.rankRow)
            .children(
              h.div.class(styles.rankFill).style({ width: `${(item.count / top) * 100}%` }),
              h.span.class(styles.rank).children(String(index + 1)),
              item.cover !== undefined &&
                h.div.class(styles.above).children(Cover(h, item.cover, item.name)),
              h.div
                .class(styles.rankName)
                .children(
                  h.p.class(styles.ellipsis).attr('title', item.name).children(item.name),
                  item.detail !== null &&
                    h.p.class(classes(styles.detail, styles.ellipsis)).children(item.detail),
                ),
              h.span.class(styles.count).children(formatCount(item.count)),
            ),
        ),
      )
}
