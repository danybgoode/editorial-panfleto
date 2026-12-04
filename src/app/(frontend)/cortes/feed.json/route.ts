import { after } from 'next/server'

import { feedPosts } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { tellDecision } from '@/lib/cortes/telegram'
import { tick } from '@/lib/cortes/tick'
import { renderNextReel } from '@/lib/reels/pipeline'
import { getServerSideURL } from '@/utilities/getURL'

// What feeder queues in Buffer (format: feeder/plan.py, a live campaign): cortes the owner said yes to, and drafts
// nobody blocked before their deadline (settled here, so the visit that closes the window takes them). Its visit every
// ten minutes is also the writer's clock, after the answer is sent. A store that is down is a 503, never an empty list.
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(request: Request) {
  const now = Date.now()
  const gatewayToken = process.env.AI_GATEWAY_API_KEY || request.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN
  after(async () => {
    try {
      const outcome = await tick(now, gatewayToken)
      if (outcome !== 'too soon') console.info('[cortes]', outcome)
    } catch (error) {
      console.error('[cortes] tick failed', { message: String(error) })
    }
  })
  // Then a reel, if one is due (lib/reels): rendered a visit or two before the corte goes out.
  after(async () => {
    try {
      const store = corteStore()
      const outcome = await renderNextReel(store, await store.recent(16), now)
      if (outcome !== 'nothing to render') console.info('[reels]', outcome)
    } catch (error) {
      console.error('[reels] render failed', { message: String(error) })
    }
  })
  try {
    const store = corteStore()
    const { cortes, settled } = await store.settle(await store.recent(16), now)
    if (settled.length) after(() => Promise.all(settled.map((corte) => tellDecision(corte, { auto: true }))))
    const posts = feedPosts(cortes, getServerSideURL(), now)
    return Response.json({ posts }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } })
  } catch (error) {
    console.error('[cortes] feed unavailable', { message: String(error) })
    return Response.json({ error: 'unavailable' }, { headers: { 'Cache-Control': 'no-store' }, status: 503 })
  }
}
