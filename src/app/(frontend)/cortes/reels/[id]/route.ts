import { corteStore, isCorteId } from '@/lib/cortes/store'
import { reelJobAuthorized } from '@/lib/reels/auth'
import { MAX_REEL_BYTES, saveReel } from '@/lib/reels/pipeline'

// PUT /cortes/reels/<id>?hash=<reel hash>: the mp4 the VM rendered for that corte's text, as the request body.
// 200 saved; 409 when the corte changed while it rendered (the next job makes the new one); 404 for a corte gone.
export const dynamic = 'force-dynamic'

const reply = (outcome: string, status: number) =>
  Response.json({ outcome }, { headers: { 'Cache-Control': 'no-store' }, status })

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!reelJobAuthorized(request)) return new Response(null, { status: 404 })
  const { id } = await params
  const hash = new URL(request.url).searchParams.get('hash') || ''
  if (!isCorteId(id) || !/^[0-9a-z]{1,16}$/.test(hash)) return reply('bad request', 400)

  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_REEL_BYTES) return reply('bad size', 413)
  // An mp4 starts with an `ftyp` box; anything else is not a reel.
  if (Buffer.from(bytes.subarray(4, 8)).toString('latin1') !== 'ftyp') return reply('not an mp4', 415)

  try {
    const outcome = await saveReel(corteStore(), { bytes, corteId: id, hash })
    console.info('[reels]', outcome, id)
    if (outcome === 'saved') return reply(outcome, 200)
    if (outcome === 'stale') return reply(outcome, 409)
    if (outcome === 'gone') return reply(outcome, 404)
    return reply(outcome, 503)
  } catch (error) {
    console.error('[reels] save failed', { message: String(error) })
    return reply('unavailable', 503)
  }
}
