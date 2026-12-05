import { recordRead } from '@/lib/reads'

// One read of a story (lib/reads.ts), sent by ReadBeacon. Takes only a URL: no reader, no cookie, nothing stored but a
// count per story and day.
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let url = ''
  try {
    url = String(((await request.json()) as { url?: unknown }).url || '')
  } catch {
    return new Response(null, { status: 400 })
  }
  if (!/^https?:\/\//i.test(url) || url.length > 2000) return new Response(null, { status: 400 })
  try {
    await recordRead(url)
  } catch (error) {
    console.error('[leido] could not count', { message: String(error) })
  }
  return new Response(null, { headers: { 'Cache-Control': 'no-store' }, status: 204 })
}
