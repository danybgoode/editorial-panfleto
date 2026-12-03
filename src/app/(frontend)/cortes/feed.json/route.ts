import { after } from 'next/server'

import { feedPosts } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { tick } from '@/lib/cortes/tick'
import { getServerSideURL } from '@/utilities/getURL'

// What feeder queues in Buffer (format: feeder/plan.py, a live campaign): only cortes the owner said yes to. Its visit every
// ten minutes is also the writer's clock, after the answer is sent. A store that is down is a 503, never an empty list.
export const dynamic = 'force-dynamic'
export const maxDuration = 120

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
  try {
    const posts = feedPosts(await corteStore().recent(16), getServerSideURL(), now)
    return Response.json({ posts }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } })
  } catch (error) {
    console.error('[cortes] feed unavailable', { message: String(error) })
    return Response.json({ error: 'unavailable' }, { headers: { 'Cache-Control': 'no-store' }, status: 503 })
  }
}
