import type { Bucket as RangeBucket } from '@kiku/domain/Library/Range'
import type { Html } from 'effect/ui/html'
import { css } from '#styled-system/css'

const focus = { outline: '2px solid', outlineColor: 'var(--tone)', outlineOffset: '2px' }

const mono = { fontFamily: 'mono', fontVariantNumeric: 'tabular-nums' } as const

/** Two lines at most, then an ellipsis. */
const twoLines = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: '2',
  overflow: 'hidden',
} as const

/**
 * The page is a CD's liner notes: a catalog strip, a jewel case for the
 * playing track, a spec sheet of numbers, obi strips on the top albums, and
 * a tracklist. Each section takes one Sekai unit color for its accents.
 */
export const styles = {
  shell: css({ minH: '100vh', bg: 'paper', '--tone': '{colors.vbsTone}' }),
  header: css({
    position: 'sticky',
    top: '0',
    zIndex: '3',
    display: 'flex',
    alignItems: 'center',
    gap: { base: '3', md: '5' },
    h: '16',
    px: { base: '4', lg: '8' },
    bg: 'rgb(255 251 252 / 88%)',
    backdropFilter: 'blur(10px)',
    '@media (max-width: 359px)': { px: '3', gap: '2' },
  }),
  brand: css({
    display: 'flex',
    alignItems: 'center',
    gap: '2.5',
    flexShrink: '0',
    fontSize: '1.5rem',
    fontWeight: '900',
    letterSpacing: '-0.03em',
    lineHeight: '1',
  }),
  // The range buttons need the room on the narrowest phones; the logo stays.
  wordmark: css({
    display: 'flex',
    alignItems: 'baseline',
    gap: '1.5',
    '@media (max-width: 359px)': { srOnly: true },
    // 聞く: "to listen", what kiku means.
    '& small': {
      display: { base: 'none', sm: 'inline' },
      color: 'vbsTone',
      fontSize: '0.8rem',
      fontWeight: '700',
      letterSpacing: '0.05em',
    },
  }),
  // The mascot bobs, and turns to look when the pointer comes near.
  logo: css({
    w: { base: '9', sm: '11' },
    h: { base: '9', sm: '11' },
    animation: 'bob 3s ease-in-out infinite',
    transition: 'rotate 300ms cubic-bezier(.34,1.56,.64,1)',
    _hover: { rotate: '-14deg' },
    _motionReduce: { animation: 'none', transition: 'none' },
  }),
  // The spine text of a CD: catalog number, owner, and month.
  catalog: css({
    ...mono,
    display: { base: 'none', lg: 'block' },
    color: 'faint',
    fontSize: '0.72rem',
    letterSpacing: '0.1em',
    whiteSpace: 'nowrap',
  }),
  ellipsis: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),

  // The range picker as a tracklist: the chosen range is the one playing.
  segmented: css({ display: 'flex', gap: { base: '3', sm: '6' }, ml: 'auto' }),
  segment: css({
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: '1.5',
    h: '9',
    color: 'muted',
    fontSize: { base: '0.9rem', sm: '1.05rem' },
    fontWeight: '700',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    transition: 'color 150ms ease',
    // An underline that draws in from the left.
    _after: {
      content: '""',
      position: 'absolute',
      left: '0',
      right: '0',
      bottom: '0.5',
      h: '2px',
      borderRadius: 'full',
      bg: 'vbsTone',
      transform: 'scaleX(0)',
      transformOrigin: 'left',
      transition: 'transform 250ms cubic-bezier(.34,1.56,.64,1)',
    },
    _hover: { color: 'ink', _after: { transform: 'scaleX(0.35)' } },
    '&[aria-pressed=true]': { color: 'ink', _after: { transform: 'scaleX(1)' } },
    '& [data-n]': {
      ...mono,
      display: { base: 'none', sm: 'inline' },
      color: 'faint',
      fontSize: '0.7rem',
      fontWeight: '500',
    },
    _focusVisible: focus,
    '@media (max-width: 399px)': { fontSize: '0.82rem' },
  }),

  page: css({ maxW: '1440px', mx: 'auto', px: { base: '4', lg: '8' }, pb: '20' }),
  // Sections hang below an ink rule, like the blocks of a printed insert.
  section: css({
    display: 'flex',
    flexDirection: 'column',
    gap: { base: '5', lg: '7' },
    mt: { base: '16', lg: '28' },
    minW: '0',
  }),
  // Two columns on wide screens: the wider one first.
  split: css({
    display: 'grid',
    gridTemplateColumns: { base: 'minmax(0, 1fr)', lg: 'minmax(0, 7fr) minmax(0, 5fr)' },
    columnGap: { lg: '14' },
  }),
  waiting: css({ opacity: '0.55', transition: 'opacity 150ms ease' }),

  // One Sekai unit color per section. Labels, ranks, bars, and fills inside use it.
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

  head: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '3',
  }),
  // A section's place on the record: side A holds the stats, side B the log and setup.
  side: css({
    ...mono,
    alignSelf: 'center',
    px: '2.5',
    py: '1',
    borderRadius: 'full',
    bg: 'var(--tone)',
    color: 'white',
    fontSize: '0.75rem',
    fontWeight: 'medium',
    lineHeight: '1.2',
  }),
  colophon: css({
    ...mono,
    display: 'flex',
    justifyContent: 'space-between',
    gap: '4',
    mt: { base: '20', lg: '32' },
    color: 'faint',
    fontSize: '0.72rem',
    letterSpacing: '0.1em',
  }),
  titleGroup: css({ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '3' }),
  // Section titles: big, heavy, and tight.
  label: css({
    fontSize: { base: '1.9rem', lg: '2.6rem' },
    fontWeight: '900',
    letterSpacing: '-0.035em',
    lineHeight: '1',
    whiteSpace: 'nowrap',
  }),
  // The small print next to a title, such as the range it covers.
  caption: css({
    ...mono,
    color: 'var(--tone)',
    fontSize: '0.75rem',
    fontWeight: 'medium',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
  }),
  aside: css({ ...mono, color: 'muted', fontSize: '0.85rem' }),

  // The playing track: a jewel case with its disc slid out, and the title set huge.
  hero: css({
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: { base: 'minmax(0, 1fr)', lg: 'minmax(0, 6fr) minmax(0, 5fr)' },
    alignItems: 'center',
    gap: { base: '8', lg: '14' },
    py: { base: '6', lg: '10' },
  }),
  // The playing track: a smaller case beside its title.
  nowBlock: css({
    display: 'grid',
    gridTemplateColumns: {
      base: '7rem minmax(0, 1fr)',
      sm: '10rem minmax(0, 1fr)',
      xl: '12rem minmax(0, 1fr)',
    },
    alignItems: 'center',
    gap: { base: '4', lg: '6' },
  }),
  // The five listens before it, as big rows.
  justPlayed: css({ display: 'flex', flexDirection: 'column', gap: '3', minW: '0' }),
  justRow: css({
    display: 'grid',
    gridTemplateColumns: '3rem minmax(0, 1fr) auto',
    alignItems: 'center',
    gap: '3',
    py: '1.5',
    '& > [aria-hidden]': { w: '12', h: '12', borderRadius: '6px', fontSize: '1.2rem' },
  }),
  justTitle: css({ fontSize: '1.15rem', fontWeight: '800', letterSpacing: '-0.01em' }),
  disc: css({
    position: 'relative',
    overflowX: 'clip',
    w: 'full',
    maxW: 'none',
    aspectRatio: '1',
  }),
  case: css({
    position: 'absolute',
    inset: '0 14% 0 0',
    zIndex: '2',
    borderRadius: '6px',
    overflow: 'hidden',
    boxShadow: '0 30px 50px -28px rgb(75 10 42 / 55%)',
  }),
  cd: css({
    position: 'absolute',
    // A square, so its box stays the same size while it spins.
    top: '6%',
    right: '0',
    h: '88%',
    aspectRatio: '1',
    zIndex: '1',
    borderRadius: 'full',
    bg: 'radial-gradient(circle, {colors.paper} 0 7%, #d8cdd3 7.5% 8%, transparent 8.5%), conic-gradient(from 0deg, #e9e3ec, #c5f0ea, #f6d8ea, #fff3cc, #d4dcff, #e9e3ec)',
  }),
  spinning: css({ animation: 'spin 6s linear infinite', _motionReduce: { animation: 'none' } }),
  obiNow: css({
    position: 'absolute',
    top: '0',
    bottom: '0',
    left: '0',
    zIndex: '3',
    w: '15%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    py: '3',
    bg: 'var(--tone)',
    color: 'white',
    writingMode: 'vertical-rl',
    fontSize: { base: '0.6rem', sm: '0.8rem' },
    fontWeight: '900',
    letterSpacing: '0.12em',
    borderRadius: '6px 0 0 6px',
    '& small': { ...mono, fontSize: '0.7em', fontWeight: 'medium', letterSpacing: '0.04em' },
  }),
  nowText: css({ display: 'flex', flexDirection: 'column', gap: '2', minW: '0' }),
  nowLabel: css({
    display: 'flex',
    alignItems: 'center',
    gap: '2.5',
    color: 'var(--tone)',
    fontSize: { base: '0.95rem', sm: '1.1rem' },
    fontWeight: '800',
  }),
  nowTrack: css({
    fontSize: { base: '1.5rem', sm: '1.9rem', xl: '2.3rem' },
    fontWeight: '900',
    letterSpacing: '-0.035em',
    lineHeight: '1',
    overflowWrap: 'anywhere',
  }),
  nowArtist: css({ fontSize: { base: '1rem', lg: '1.2rem' }, fontWeight: '800' }),
  nowAlbum: css({ color: 'muted', fontWeight: '600' }),
  eq: css({ display: 'flex', alignItems: 'flex-end', gap: '3px', h: '4' }),
  eqBar: css({
    w: '4px',
    h: 'full',
    borderRadius: 'full',
    bg: 'var(--tone)',
    transformOrigin: 'bottom',
    animation: 'eq 900ms ease-in-out infinite',
    _motionReduce: { animation: 'none' },
  }),

  // The spec sheet: big numbers between hairlines, each misprinted in its unit color.
  specs: css({
    display: 'grid',
    gridTemplateColumns: {
      base: 'repeat(2, minmax(0, 1fr))',
      md: 'repeat(3, minmax(0, 1fr))',
      xl: 'repeat(6, minmax(0, 1fr))',
    },
    gap: { base: '2', lg: '3' },
  }),
  spec: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '1.5',
    py: { base: '5', lg: '6' },
    px: { base: '4', lg: '5' },
    borderRadius: '20px',
    bg: 'var(--wash)',
    minW: '0',
  }),
  specValue: css({
    fontSize: { base: '2.6rem', lg: '3.4rem' },
    fontWeight: '900',
    letterSpacing: '-0.05em',
    lineHeight: '1',
    fontVariantNumeric: 'tabular-nums',
    textShadow: '0.045em 0.04em 0 var(--soft)',
  }),
  specLabel: css({ color: 'var(--tone)', fontSize: '1rem', fontWeight: '800' }),
  specNote: css({ color: 'muted', fontSize: '0.9rem', fontWeight: '600' }),

  // Liner notes: a few sentences written from the numbers, with the key ones marked.
  prose: css({
    maxW: '38ch',
    fontSize: { base: '1.2rem', lg: '1.4rem' },
    fontWeight: '600',
    lineHeight: '1.45',
    '& b': { fontWeight: '900' },
    '& mark': {
      px: '0.15em',
      borderRadius: '4px',
      bg: 'var(--soft)',
      color: 'ink',
      fontWeight: '900',
      boxDecorationBreak: 'clone',
    },
  }),

  chart: css({
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-end',
    gap: '3px',
    h: '44',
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
    '&[data-peak] > [data-bar]': { bg: 'var(--tone)' },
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
    fontSize: '0.9rem',
    whiteSpace: 'nowrap',
    opacity: '0',
    pointerEvents: 'none',
    transition: 'opacity 100ms ease, transform 100ms ease',
    '& b': { fontFamily: 'mono', fontWeight: 'medium', fontVariantNumeric: 'tabular-nums' },
  }),
  bar: css({
    w: 'full',
    minH: '3px',
    borderRadius: '3px 3px 1px 1px',
    bg: 'ink',
    transition: 'background 100ms ease',
  }),
  axis: css({
    ...mono,
    display: 'flex',
    justifyContent: 'space-between',
    color: 'faint',
    fontSize: '0.8rem',
  }),

  // Top artists as a chart: big rank numerals and a thin bar for plays.
  ranked: css({ display: 'flex', flexDirection: 'column' }),
  rankRow: css({
    display: 'grid',
    gridTemplateColumns: '3.2rem minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: '3',
    py: '2.5',
    px: '3',
    mx: '-3',
    borderRadius: '12px',
    '&:first-child': { '--rank': '2.6rem', '--name': '1.5rem' },
  }),
  rank: css({
    color: 'var(--tone)',
    fontSize: 'var(--rank, 1.7rem)',
    fontWeight: '900',
    letterSpacing: '-0.05em',
    lineHeight: '1',
    fontVariantNumeric: 'tabular-nums',
  }),
  rankName: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '1.5',
    minW: '0',
    fontSize: 'var(--name, 1.15rem)',
    fontWeight: '800',
    lineHeight: '1.2',
  }),
  detail: css({ color: 'muted', fontSize: '0.88rem', fontWeight: '500' }),
  count: css({ ...mono, color: 'muted', fontSize: '0.9rem' }),

  // Top albums on a shelf: jewel cases, each wrapped in an obi with rank and plays.
  shelf: css({
    display: 'grid',
    gridTemplateColumns: {
      base: 'repeat(2, minmax(0, 1fr))',
      md: 'repeat(3, minmax(0, 1fr))',
      lg: 'repeat(5, minmax(0, 1fr))',
    },
    columnGap: { base: '4', lg: '6' },
    rowGap: '10',
  }),
  jewel: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '2.5',
    minW: '0',
    transition: 'transform 200ms ease',
    _motionSafe: { _hover: { transform: 'translateY(-6px) rotate(-1.5deg)' } },
  }),
  jewelCase: css({
    position: 'relative',
    aspectRatio: '1',
    borderRadius: '4px',
    overflow: 'hidden',
    boxShadow: '0 18px 30px -18px rgb(75 10 42 / 50%)',
    // The light catching the plastic.
    _after: {
      content: '""',
      position: 'absolute',
      inset: '0',
      zIndex: '1',
      bg: 'linear-gradient(115deg, rgb(255 255 255 / 28%) 0 18%, transparent 19%)',
      pointerEvents: 'none',
    },
  }),
  obi: css({
    position: 'absolute',
    top: '0',
    bottom: '0',
    left: '0',
    zIndex: '2',
    w: '20%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    py: '2',
    bg: 'var(--tone)',
    color: 'white',
    writingMode: 'vertical-rl',
    fontSize: '0.8rem',
    fontWeight: '900',
    letterSpacing: '0.12em',
    '& small': { ...mono, fontSize: '0.68rem', fontWeight: 'medium', letterSpacing: '0' },
  }),
  jewelName: css({ ...twoLines, fontSize: '1.05rem', fontWeight: '800', lineHeight: '1.2' }),

  // Top tracks as a CD's tracklist.
  tracklist: css({ display: 'flex', flexDirection: 'column' }),
  track: css({
    display: 'grid',
    gridTemplateColumns: '2.4rem minmax(0, 1fr) auto',
    alignItems: 'baseline',
    columnGap: '3',
    py: '2.5',
  }),
  trackNumber: css({ ...mono, color: 'var(--tone)', fontSize: '0.95rem' }),
  trackTitle: css({
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: { base: '1.15rem', lg: '1.35rem' },
    fontWeight: '800',
    letterSpacing: '-0.01em',
    '& span': {
      ml: '2',
      color: 'muted',
      fontSize: '0.9rem',
      fontWeight: '500',
      letterSpacing: '0',
    },
  }),

  cover: css({
    position: 'relative',
    flexShrink: '0',
    display: 'grid',
    placeItems: 'center',
    overflow: 'hidden',
    bg: 'var(--soft)',
    color: 'white',
    fontWeight: '900',
  }),
  // A background, not an `<img>`: an image that fails to load leaves the letter tile.
  coverArt: css({
    position: 'absolute',
    inset: '0',
    bgSize: 'cover',
    bgPosition: 'center',
    bgRepeat: 'no-repeat',
  }),
  coverSmall: css({ w: '10', h: '10', borderRadius: '4px', fontSize: '1rem' }),
  coverFill: css({ w: 'full', h: 'full', fontSize: '3.5rem' }),

  // Recent listens: two columns of rows, paged.
  // The footer pager links here; the margin keeps the title clear of the sticky header.
  recent: css({ scrollMarginTop: '20' }),
  table: css({
    display: 'grid',
    gridTemplateColumns: { base: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
    gridAutoFlow: { md: 'column' },
    gridTemplateRows: { md: 'repeat(10, auto)' },
    columnGap: '10',
  }),
  row: css({
    display: 'grid',
    gridTemplateColumns: '2.5rem minmax(0, 1fr) 3.5rem',
    alignItems: 'center',
    gap: '3',
    py: '2',
    px: '1.5',
    mx: '-1.5',
    borderRadius: '10px',
    fontSize: '1rem',
    fontWeight: '700',
    transition: 'background 100ms ease',
    _hover: { bg: 'var(--wash)' },
  }),
  grow: css({ flex: '1', minW: '0' }),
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
    px: '3.5',
    h: '9',
    borderRadius: 'full',
    color: 'var(--tone)',
    fontSize: '0.95rem',
    fontWeight: '700',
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
  iconButton: css({ px: '0', w: '9', justifyContent: 'center', fontSize: '1.15rem' }),
  // The heading pager shows the same position, so phones keep the footer to its two buttons.
  footPosition: css({ display: { base: 'none', sm: 'block' } }),
  position: css({
    ...mono,
    color: 'muted',
    fontSize: '0.85rem',
    whiteSpace: 'nowrap',
    '& b': { color: 'ink', fontWeight: 'medium' },
  }),
  span: css({
    ...mono,
    display: { base: 'none', sm: 'inline' },
    color: 'faint',
    fontSize: '0.85rem',
  }),
  when: css({ ...mono, color: 'faint', fontSize: '0.85rem', textAlign: 'right' }),

  // Scrobbler setup.
  setup: css({
    display: 'grid',
    gridTemplateColumns: { base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' },
    gap: { base: '6', lg: '14' },
    alignItems: 'start',
  }),
  stack: css({ display: 'flex', flexDirection: 'column', gap: '4', minW: '0' }),
  subhead: css({ fontSize: '1.3rem', fontWeight: '900', letterSpacing: '-0.02em' }),
  field: css({ display: 'flex', flexDirection: 'column', gap: '1.5' }),
  code: css({
    ...mono,
    px: '3',
    py: '2',
    borderRadius: '6px',
    bg: 'var(--wash)',
    fontSize: '0.9rem',
    wordBreak: 'break-all',
    // One tap selects the whole value where the Copy button cannot reach the clipboard.
    userSelect: 'all',
  }),
  copyRow: css({ display: 'flex', alignItems: 'center', gap: '2', '& > code': { flex: '1' } }),
  form: css({ display: 'flex', gap: '2' }),
  input: css({
    flex: '1',
    minW: '0',
    px: '3.5',
    h: '10',
    borderRadius: '10px',
    bg: 'var(--wash)',
    fontSize: '1rem',
    _placeholder: { color: 'faint' },
    transition: 'background 120ms ease',
    _focusVisible: { ...focus, bg: 'white' },
  }),
  primary: css({
    px: '4',
    h: '10',
    borderRadius: '10px',
    bg: 'var(--tone)',
    color: 'white',
    fontSize: '1rem',
    fontWeight: '700',
    cursor: 'pointer',
    _hover: { filter: 'brightness(1.08)' },
    _disabled: { bg: 'var(--wash)', color: 'faint', cursor: 'not-allowed' },
    _focusVisible: focus,
  }),
  tokenRow: css({
    display: 'flex',
    alignItems: 'center',
    gap: '3',
    py: '2',
    fontSize: '1rem',
    fontWeight: '700',
  }),
  secondary: css({
    px: '3',
    h: '8',
    borderRadius: '8px',
    color: 'muted',
    fontSize: '0.9rem',
    fontWeight: '700',
    cursor: 'pointer',
    _hover: { bg: 'var(--wash)', color: 'var(--tone)' },
    _disabled: {
      opacity: '0.4',
      cursor: 'not-allowed',
      _hover: { bg: 'transparent', color: 'muted' },
    },
    _focusVisible: focus,
  }),
  danger: css({
    px: '3',
    h: '8',
    borderRadius: '8px',
    bg: 'red',
    color: 'white',
    fontSize: '0.9rem',
    fontWeight: '700',
    cursor: 'pointer',
    _hover: { filter: 'brightness(1.1)' },
    _focusVisible: { ...focus, outlineColor: 'red' },
  }),
  actions: css({ display: 'flex', alignItems: 'center', gap: '1' }),
  notice: css({
    display: 'flex',
    flexDirection: 'column',
    gap: '2',
    p: '3',
    borderRadius: '8px',
    bg: 'var(--wash)',
    fontSize: '0.95rem',
  }),
  failure: css({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '3',
    p: '3',
    pl: '4',
    borderRadius: '12px',
    bg: 'vbsWash',
  }),
  reload: css({ display: 'inline-flex', alignItems: 'center', '--tone': '{colors.red}' }),
  muted: css({ color: 'muted', fontSize: '1rem' }),
  alert: css({ color: 'red', fontSize: '1rem' }),
  srOnly: css({ srOnly: true }),
  // A list's shape while it loads, so the page does not jump when data arrives.
  placeholder: css({
    minH: '12',
    borderRadius: '6px',
    bg: 'var(--wash)',
    animation: 'pulse 1.6s ease-in-out infinite',
    _motionReduce: { animation: 'none' },
  }),
  square: css({ aspectRatio: '1' }),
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

/** `now`, `4m`, `3h`, then the date. */
export const formatAgo = (seconds: number, now: number) => {
  const minutes = Math.max(0, Math.floor((now - seconds) / 60))
  if (minutes < 1) return 'now'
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
 * A release's cover over a tile with its first letter, so a missing or
 * broken image leaves the tile.
 */
export const Cover = <M>(
  h: Html.H<M>,
  url: string | null,
  name: string,
  size: 'small' | 'fill' = 'small',
) => {
  const src = loadable(url)
  return h.div
    .class(classes(styles.cover, size === 'small' ? styles.coverSmall : styles.coverFill))
    .attr('aria-hidden', 'true')
    .children(
      initialOf(name),
      // A JSON string is a valid CSS string, so quotes in the URL stay inside it.
      src !== null &&
        h.div.class(styles.coverArt).style({ backgroundImage: `url(${JSON.stringify(src)})` }),
    )
}

/** Gray rows in the shape of a list that is still loading. */
export const Placeholder = <M>(h: Html.H<M>, rows: number, layout: string) =>
  h.div
    .class(layout)
    .attr('aria-hidden', 'true')
    .children(
      Array.from({ length: rows }, (_, index) =>
        h.div.key(String(index)).class(styles.placeholder),
      ),
    )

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
  index < length / 5
    ? { left: '0' }
    : index >= length - length / 5
      ? { right: '0' }
      : { left: '50%', translate: '-50% 0' }

/**
 * Listens per bucket as bars, with the busiest one in the section's color and
 * a tooltip per bar with its share of the range.
 */
export const ActivityChart = <M>(h: Html.H<M>, buckets: ReadonlyArray<Bucket>) => {
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.listenCount))
  const total = buckets.reduce((sum, bucket) => sum + bucket.listenCount, 0)
  const middle = buckets[Math.floor(buckets.length / 2)]
  return h.div.class(css({ display: 'flex', flexDirection: 'column', gap: '2' })).children(
    h.div
      .class(styles.chart)
      .attr('role', 'img')
      .attr('aria-label', `Listens over time, up to ${formatCount(peak)} in one period`)
      .children(
        buckets.map((bucket, index) => {
          const height = (bucket.listenCount / peak) * 100
          return (
            h.div
              .key(String(bucket.from))
              .class(styles.column)
              // The busiest period is inked in the section's color.
              .attr('data-peak', bucket.listenCount === peak && peak > 0 ? '' : undefined)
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
          )
        }),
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

/** A ranked row: a name, an optional line under it, and its listens. */
export type RankedItem = Readonly<{ name: string; detail: string | null; count: number }>

/** A count with its unit for screen readers. */
const Listens = <M>(h: Html.H<M>, count: number) =>
  h.span
    .class(styles.count)
    .children(
      formatCount(count),
      h.span.class(styles.srOnly).children(count === 1 ? ' listen' : ' listens'),
    )

/** A chart: big rank numerals, and a wash behind each row as wide as its plays against the first. */
export const RankedList = <M>(h: Html.H<M>, items: ReadonlyArray<RankedItem>) => {
  const top = Math.max(1, items[0]?.count ?? 1)
  return items.length === 0
    ? h.p.class(styles.muted).children('No listens in this range.')
    : h.ol.class(styles.ranked).children(
        items.map((item, index) =>
          h.li
            .key(`${index}:${item.name}`)
            .class(styles.rankRow)
            .style({
              background: `linear-gradient(to right, var(--wash) ${(item.count / top) * 100}%, transparent 0)`,
            })
            .children(
              h.span.class(styles.rank).children(String(index + 1)),
              h.div
                .class(styles.rankName)
                .children(
                  h.p.class(styles.ellipsis).attr('title', item.name).children(item.name),
                  item.detail !== null &&
                    h.p.class(classes(styles.detail, styles.ellipsis)).children(item.detail),
                ),
              Listens(h, item.count),
            ),
        ),
      )
}

/** A top tracks list set like the back of a CD: `01`, the title, the artist, and plays. */
export const Tracklist = <M>(h: Html.H<M>, items: ReadonlyArray<RankedItem>) =>
  items.length === 0
    ? h.p.class(styles.muted).children('No listens in this range.')
    : h.ol.class(styles.tracklist).children(
        items.map((item, index) =>
          h.li
            .key(`${index}:${item.name}:${item.detail ?? ''}`)
            .class(styles.track)
            .children(
              h.span.class(styles.trackNumber).children(String(index + 1).padStart(2, '0')),
              h.p
                .class(styles.trackTitle)
                .attr('title', item.name)
                .children(item.name, item.detail !== null && h.span.children(item.detail)),
              Listens(h, item.count),
            ),
        ),
      )

/** An album on the shelf. */
export type ShelfItem = RankedItem & Readonly<{ cover: string | null }>

const tones = [styles.vbs, styles.miku, styles.wxs, styles.leo, styles.mmj, styles.n25]

/**
 * Top albums as jewel cases, each wrapped in an obi strip that gives its rank
 * (第1位, first place) and plays (595回, 595 times), in a different unit color.
 */
export const Shelf = <M>(h: Html.H<M>, items: ReadonlyArray<ShelfItem>) =>
  items.length === 0
    ? h.p.class(styles.muted).children('No listens in this range.')
    : h.ol.class(styles.shelf).children(
        items.map((item, index) =>
          h.li
            .key(`${index}:${item.name}:${item.detail ?? ''}`)
            .class(classes(styles.jewel, tones[index % tones.length]!))
            .children(
              h.div.class(styles.jewelCase).children(
                Cover(h, item.cover, item.name, 'fill'),
                h.div
                  .class(styles.obi)
                  .attr('aria-hidden', 'true')
                  .children(
                    h.span.children(`第${index + 1}位`),
                    h.small.children(`${item.count}回`),
                  ),
              ),
              h.div.children(
                h.p.class(styles.jewelName).attr('title', item.name).children(item.name),
                item.detail !== null &&
                  h.p.class(classes(styles.detail, styles.ellipsis)).children(item.detail),
                h.p
                  .class(styles.srOnly)
                  .children(`Number ${index + 1}, ${formatCount(item.count)} listens`),
              ),
            ),
        ),
      )
