import { timingSafeEqual } from 'node:crypto'
import { revalidatePath } from 'next/cache'

// POST /next/revalidate: every static page is regenerated on its next visit. The VM's deploy (deploy/oci/site/update.sh)
// calls it from inside the container after a new image is healthy: the image's prerendered pages were built against a
// throwaway database in CI (the real one is on the VM's private network), so they lack the cortes and the read counts
// until regenerated. Bearer CRON_SECRET; anything else is a plain 404.

export const dynamic = 'force-dynamic'

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  const header = request.headers.get('authorization')
  if (!secret || secret.length < 32 || !header?.startsWith('Bearer ')) return false
  const given = Buffer.from(header.slice('Bearer '.length).trim())
  const expected = Buffer.from(secret)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function POST(request: Request) {
  if (!authorized(request)) return new Response(null, { status: 404 })
  revalidatePath('/', 'layout')
  return Response.json({ revalidated: true }, { headers: { 'Cache-Control': 'private, no-store' } })
}
