// The design tokens for what is drawn outside the browser's CSS (share cards, carousel slides, reels): the light
// theme of src/app/(frontend)/styles/tokens.css, which stays the source. tests/int/design-system checks they match.
export const TOKENS = {
  accent: '#7b1e2b',
  // The brighter red of the Última hora reel's tab, and the navy's light tint (dark theme navy).
  alert: '#a1262f',
  navyLight: '#b8c8df',
  ink: '#171513',
  muted: '#6f6860',
  navy: '#17263a',
  paper: '#fbfaf7',
  paperMuted: '#f4f0ea',
  rose: '#f0a0a9',
  rule: '#d8d1c8',
} as const
