import { appIconPath, SEASON_GROUND, seasonFor } from '@/lib/season'

// The installed app's manifest: the usual one, with the season's icons and splash ground when there is a season.
export const dynamic = 'force-dynamic'

export function GET() {
  const season = seasonFor()
  return Response.json(
    {
      background_color: season ? SEASON_GROUND[season] : '#fbfaf7',
      description: 'Las noticias del día, ordenadas por cuántos medios las cubren. Tu portada y tu lector, sin algoritmo.',
      display: 'standalone',
      icons: ([192, 512] as const).map((size) => ({ sizes: `${size}x${size}`, src: appIconPath(size), type: 'image/png' })),
      id: '/',
      lang: 'es',
      name: 'Panfleto',
      scope: '/',
      short_name: 'Panfleto',
      start_url: '/',
      theme_color: '#fbfaf7',
    },
    { headers: { 'Cache-Control': 'public, max-age=3600', 'Content-Type': 'application/manifest+json' } },
  )
}
