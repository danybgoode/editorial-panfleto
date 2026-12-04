import { reelReady } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { validReviewKey } from '@/lib/cortes/telegram'
import { getReel } from '@/lib/reels/storage'

// The reel Buffer fetches for Instagram. Approved cortes only (a draft's with the review key), and only a reel that
// shows the corte as it stands. Byte ranges are honoured: video players and some fetchers ask for them.
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const corte = await corteStore().get(id).catch(() => null)
  const reviewing = validReviewKey(id, new URL(request.url).searchParams.get('llave'))
  if (!corte || !corte.reel || !reelReady(corte) || (corte.status !== 'approved' && !reviewing)) {
    return new Response(null, { status: 404 })
  }
  const bytes = await getReel(corte.reel.key)
  if (!bytes) return new Response(null, { status: 404 })

  const headers = {
    'Accept-Ranges': 'bytes',
    'Cache-Control': corte.status === 'approved' ? 'public, max-age=3600' : 'private, no-store',
    'Content-Type': 'video/mp4',
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '')
  if (range && (range[1] || range[2])) {
    const size = bytes.length
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start >= size || start > end) {
      return new Response(null, { headers: { 'Content-Range': `bytes */${size}` }, status: 416 })
    }
    return new Response(bytes.slice(start, end + 1), {
      headers: { ...headers, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}` },
      status: 206,
    })
  }
  return new Response(bytes, { headers: { ...headers, 'Content-Length': String(bytes.length) } })
}
