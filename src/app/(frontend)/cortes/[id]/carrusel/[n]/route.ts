import sharp from 'sharp'

import { carouselSlides, listNames, longDate } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { validReviewKey } from '@/lib/cortes/telegram'
import { slideCard, type Slide } from '@/lib/social/card'
import { sectionSlug } from '@/lib/taxonomy'

// One slide of a section's Instagram carousel (/cortes/<id>/carrusel/<n>.jpg): 0 is the cover, then one per story,
// then the way to the section. JPEG, the one format Instagram's publishing API takes. A draft's only with the key.
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n: raw } = await params
  const match = /^(\d+)\.jpg$/.exec(raw)
  const corte = match ? await corteStore().get(id).catch(() => null) : null
  const reviewing = validReviewKey(id, new URL(request.url).searchParams.get('llave'))
  if (!match || !corte || corte.kind !== 'seccion' || (corte.status !== 'approved' && !reviewing)) {
    return new Response(null, { status: 404 })
  }
  const n = Number(match[1])
  const total = corte.items.length
  if (n >= carouselSlides(corte)) return new Response(null, { status: 404 })
  const section = corte.section || 'la sección'
  const slide: Slide =
    n === 0
      ? { date: longDate(corte.at.slice(0, 10)), kind: 'cover', section, total }
      : n <= total
        ? {
            index: n, kind: 'story', outlets: listNames(corte.items[n - 1].outlets.map((o) => o.name)), section,
            title: corte.items[n - 1].title, total,
          }
        : { kind: 'end', section, url: `panfleto.com.mx/sections/${sectionSlug(section)}` }

  const card = await slideCard(slide)
  const jpeg = await sharp(Buffer.from(await card.arrayBuffer())).jpeg({ quality: 92 }).toBuffer()
  return new Response(new Uint8Array(jpeg), {
    headers: { 'Cache-Control': corte.status === 'approved' ? 'public, max-age=300' : 'private, no-store', 'Content-Type': 'image/jpeg' },
  })
}
