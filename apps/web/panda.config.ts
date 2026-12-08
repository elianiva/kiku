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
      tokens: {
        colors: {
          ink: { value: 'oklch(28.4% 0.109 3.907)' },
          muted: { value: 'oklch(54.2% 0.034 322.5)' },
          faint: { value: 'oklch(72% 0.03 330)' },
          line: { value: 'oklch(92.5% 0.032 345)' },
          paper: { value: 'oklch(98.4% 0.007 350)' },
          sheet: { value: 'oklch(99.6% 0.002 350)' },
          accent: { value: 'oklch(59.2% 0.249 0.584)' },
          accentSoft: { value: 'oklch(82.3% 0.12 346.018)' },
          red: { value: 'oklch(50.5% 0.213 27.518)' },
          // Project Sekai unit colors, each with a pastel wash for its cell.
          miku: { value: '#33ccbb' },
          mikuWash: { value: '#e8faf7' },
          leo: { value: '#4455dd' },
          leoWash: { value: '#eef0fd' },
          mmj: { value: '#6ccb20' },
          mmjWash: { value: '#f1fae8' },
          vbs: { value: '#ee1166' },
          vbsWash: { value: '#fdebf2' },
          wxs: { value: '#ff9900' },
          wxsWash: { value: '#fff5e6' },
          n25: { value: '#884499' },
          n25Wash: { value: '#f5edf7' },
        },
        fonts: {
          sans: { value: '"Google Sans", ui-sans-serif, system-ui, sans-serif' },
          mono: { value: '"IBM Plex Mono", ui-monospace, monospace' },
        },
      },
    },
  },
})
