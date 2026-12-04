import sharp from 'sharp'

import { listNames, longDate, corteName } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { validReviewKey } from '@/lib/cortes/telegram'
import { listCard } from '@/lib/social/card'

// The picture Buffer fetches for Instagram. JPEG, the one format Instagram's publishing API takes. A draft's is drawn only for
// the review page, which carries the key.
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const corte = await corteStore().get(id).catch(() => null)
  const reviewing = validReviewKey(id, new URL(request.url).searchParams.get('llave'))
  if (!corte || (corte.status !== 'approved' && !reviewing)) return new Response(null, { status: 404 })
  const card = await listCard({
    date: longDate(corte.at.slice(0, 10)),
    items: corte.items.map((item) => ({ outlets: listNames(item.outlets.map((o) => o.name)), title: item.title })),
    kicker: corteName(corte),
  })
  const jpeg = await sharp(Buffer.from(await card.arrayBuffer())).jpeg({ quality: 92 }).toBuffer()
  return new Response(new Uint8Array(jpeg), {
    headers: { 'Cache-Control': corte.status === 'approved' ? 'public, max-age=300' : 'private, no-store', 'Content-Type': 'image/jpeg' },
  })
}
