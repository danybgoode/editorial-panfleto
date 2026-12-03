import { getHouseKey } from '@/lib/house/edition'
import { minifluxFetchAs, type MinifluxEntry } from '@/lib/miniflux/client'
import { shareCard, shareCardSize } from '@/lib/social/card'

// What a shared story looks like on X, Threads, WhatsApp or Facebook: its own headline and who published it, in our type.
// Never the publisher's photo, which is not ours to redistribute.
export const alt = 'Titular y medio de la historia, en la Edición Panfleto'
export const contentType = 'image/png'
export const revalidate = 3600
export const size = shareCardSize

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const entryId = Number((await params).id)
  const key = getHouseKey()
  let headline = 'Las noticias del día, sin algoritmo.'
  let kicker = 'Edición Panfleto'

  if (key && Number.isInteger(entryId) && entryId > 0) {
    try {
      const entry = await minifluxFetchAs<MinifluxEntry>(key, `/entries/${entryId}`, { timeoutMs: 8000 })
      headline = entry.title || headline
      kicker = entry.feed?.title || kicker
    } catch (error) {
      console.warn('[card] story not available', { entryId, message: String(error) })
    }
  }

  return shareCard({ headline, kicker })
}
