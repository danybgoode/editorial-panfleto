import { headline } from '@/lib/cortes/page'
import { publishedCortes } from '@/lib/cortes/store'
import { escapeXml, xmlResponse } from '@/lib/cortes/xml'
import { getServerSideURL } from '@/utilities/getURL'

// Google's news sitemap: only the last two days, by its own rules.
export const dynamic = 'force-dynamic'

export async function GET() {
  const base = getServerSideURL()
  const since = Date.now() - 48 * 3_600_000
  const urls = (await publishedCortes(16))
    .filter((corte) => corte.createdAt >= since)
    .map(
      (corte) =>
        `<url><loc>${base}/cortes/${corte.id}</loc><news:news><news:publication><news:name>Panfleto</news:name><news:language>es</news:language></news:publication><news:publication_date>${new Date(corte.decidedAt || corte.createdAt).toISOString()}</news:publication_date><news:title>${escapeXml(headline(corte))}</news:title></news:news></url>`,
    )
  return xmlResponse(
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${urls.join('')}</urlset>`,
    'application/xml',
  )
}
