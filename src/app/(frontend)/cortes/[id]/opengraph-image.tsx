import { corteName } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { shareCard, shareCardSize } from '@/lib/social/card'

export const alt = 'El titular principal de esta edición de Panfleto'
export const contentType = 'image/png'
export const dynamic = 'force-dynamic'
export const size = shareCardSize

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const corte = await corteStore().get((await params).id).catch(() => null)
  return corte?.status === 'approved'
    ? shareCard({ headline: corte.items[0].title, kicker: corteName(corte) })
    : shareCard({ headline: 'Las noticias del día, ordenadas por cuántos medios las cubren.', kicker: 'Los cortes' })
}
