// Panflo's seasons: which icons, masthead mark and share card the site wears today, by the date in Mexico City.
// Outside a season everything is the usual "P". Each season has its own URLs (public/seasonal/<season>/), so no
// browser is left holding last season's icon. Add a season here, its files there, and its mark in src/assets/seasonal.
export type Season = 'esfera' | 'findeano'

// The ground each season's art sits on.
export const SEASON_GROUND: Record<Season, string> = { esfera: '#17263a', findeano: '#171513' }

// 1–25 December: Panflo as an ornament. 26 December–6 January: the mirror ball that drops at midnight.
export const seasonFor = (now = Date.now()): null | Season => {
  const day = new Intl.DateTimeFormat('en-CA', { day: '2-digit', month: '2-digit', timeZone: 'America/Mexico_City' }).format(new Date(now))
  if (day >= '12-01' && day <= '12-25') return 'esfera'
  if (day >= '12-26' || day <= '01-06') return 'findeano'
  return null
}

const base = (now?: number) => {
  const season = seasonFor(now)
  return season ? `/seasonal/${season}` : ''
}

export const shareImagePath = (now?: number) => `${base(now)}/og-default.png`
export const appIconPath = (size: 192 | 512, now?: number) => `${base(now)}/icon-${size}.png`

export const iconsFor = (now?: number) => {
  const at = base(now)
  return {
    apple: [{ sizes: '180x180', url: `${at}/apple-touch-icon.png` }],
    icon: [
      // A browser given an SVG or an .ico prefers it, so in season only the seasonal PNGs are offered.
      ...(at ? [] : [{ sizes: '32x32', url: '/favicon.ico' }, { type: 'image/svg+xml', url: '/favicon.svg' }]),
      { sizes: '16x16', type: 'image/png', url: `${at}/favicon-16x16.png` },
      { sizes: '32x32', type: 'image/png', url: `${at}/favicon-32x32.png` },
    ],
    other: [{ color: '#171513', rel: 'mask-icon', url: '/safari-pinned-tab.svg' }],
  }
}
