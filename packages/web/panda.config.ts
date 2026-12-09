import { defineConfig } from '@pandacss/dev'

export default defineConfig({
  presets: ['@pandacss/preset-base', '@pandacss/preset-panda'],
  preflight: true,
  optimize: { removeUnusedTokens: true, removeUnusedKeyframes: true },
  include: ['./src/**/*.ts'],
  exclude: [],
  outdir: 'styled-system',
  // The app imports the generated code as `#styled-system/*` (see `imports` in package.json).
  importMap: '#styled-system',
  globalCss: {
    html: {
      // Every size and gap is in rem, so this scales the whole page together.
      fontSize: '112.5%',
      color: 'ink',
      bg: 'paper',
      fontFamily: 'sans',
      fontSynthesis: 'none',
      WebkitFontSmoothing: 'antialiased',
      textRendering: 'optimizeLegibility',
    },
    body: { minW: '320px', minH: '100vh' },
  },
  theme: {
    extend: {
      keyframes: {
        eq: { '0%, 100%': { transform: 'scaleY(0.35)' }, '50%': { transform: 'scaleY(1)' } },
        spin: { to: { transform: 'rotate(360deg)' } },
        pulse: { '50%': { opacity: '0.5' } },
        bob: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-4px)' },
        },
      },
      tokens: {
        colors: {
          ink: { value: 'oklch(28.4% 0.109 3.907)' },
          // Every text color reads at 4.5:1 or more on paper and on each unit's wash.
          muted: { value: 'oklch(44% 0.036 322.5)' },
          faint: { value: 'oklch(53% 0.03 330)' },
          line: { value: '#f3e5ec' },
          paper: { value: '#fffbfc' },
          red: { value: 'oklch(50.5% 0.213 27.518)' },
          // Project Sekai unit colors as pastels. `tone` is readable text, `soft`
          // fills bars, and `wash` fills a cell.
          mikuTone: { value: '#0b7d71' },
          mikuSoft: { value: '#a6e9df' },
          mikuWash: { value: '#e5f8f4' },
          leoTone: { value: '#4455dd' },
          leoSoft: { value: '#bfc5f7' },
          leoWash: { value: '#eef0fe' },
          mmjTone: { value: '#3b7810' },
          mmjSoft: { value: '#c6eca0' },
          mmjWash: { value: '#effae4' },
          vbsTone: { value: '#cc0f57' },
          vbsSoft: { value: '#ffb5d0' },
          vbsWash: { value: '#ffebf2' },
          wxsTone: { value: '#a65c00' },
          wxsSoft: { value: '#ffd49e' },
          wxsWash: { value: '#fff4e4' },
          n25Tone: { value: '#884499' },
          n25Soft: { value: '#ddbae7' },
          n25Wash: { value: '#f7eef9' },
        },
        fonts: {
          sans: { value: 'Allo, ui-sans-serif, system-ui, sans-serif' },
          mono: { value: '"IBM Plex Mono", ui-monospace, monospace' },
        },
      },
    },
  },
})
