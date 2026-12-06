import { cookies } from 'next/headers'
import { after } from 'next/server'

import { loadPersonalizedEdition } from '@/lib/personalized/load'
import { SESSION_COOKIE } from '@/lib/personalized/session'

// GET /tu-edicion/secciones: the categories of a signed-in reader's own edition, for the header to show instead of
// the house edition's. The header and footer are rendered once for everyone (utilities/navSections.ts), so the
// reader's own nav is filled in by the browser. Anyone else gets an empty list.
export const dynamic = 'force-dynamic'

const reply = (categories: string[]) =>
  Response.json({ categories }, { headers: { 'Cache-Control': 'private, no-store' } })

export async function GET() {
  try {
    const loaded = await loadPersonalizedEdition((await cookies()).get(SESSION_COOKIE)?.value)
    if (loaded?.refresh) after(loaded.refresh)
    return reply(loaded?.edition?.sections?.map((section) => section.category) ?? [])
  } catch {
    return reply([])
  }
}
