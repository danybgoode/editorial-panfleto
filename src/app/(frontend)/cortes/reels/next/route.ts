import { corteStore } from '@/lib/cortes/store'
import { reelJobAuthorized } from '@/lib/reels/auth'
import { nextReelJob } from '@/lib/reels/pipeline'

// GET /cortes/reels/next: the next reel for the VM to render (lib/reels/pipeline.ts), or 204 when none is due.
// Asked every ten minutes by panfleto-reels.timer on the VM.
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }

export async function GET(request: Request) {
  if (!reelJobAuthorized(request)) return new Response(null, { status: 404 })
  try {
    const job = await nextReelJob(await corteStore().recent(16), Date.now())
    return job ? Response.json(job, { headers }) : new Response(null, { headers, status: 204 })
  } catch (error) {
    console.error('[reels] next job unavailable', { message: String(error) })
    return Response.json({ error: 'unavailable' }, { headers, status: 503 })
  }
}
