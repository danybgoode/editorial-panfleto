import { headline, summary } from '@/lib/cortes/page'
import { publishedCortes } from '@/lib/cortes/store'
import { escapeXml, xmlResponse } from '@/lib/cortes/xml'
import { getServerSideURL } from '@/utilities/getURL'

export const dynamic = 'force-dynamic'

export async function GET() {
  const base = getServerSideURL()
  const items = (await publishedCortes(30)).map((corte) => {
    const url = `${base}/cortes/${corte.id}`
    return `<item><title>${escapeXml(headline(corte))}</title><link>${url}</link><guid isPermaLink="true">${url}</guid><pubDate>${new Date(corte.decidedAt || corte.createdAt).toUTCString()}</pubDate><description>${escapeXml(summary(corte))}</description></item>`
  })
  return xmlResponse(
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Panfleto · Los cortes</title><link>${base}/cortes</link><atom:link href="${base}/cortes/rss.xml" rel="self" type="application/rss+xml"/><description>Tres ediciones al día con lo que publicó cada medio.</description><language>es-MX</language>${items.join('')}</channel></rss>`,
    'application/rss+xml',
  )
}
