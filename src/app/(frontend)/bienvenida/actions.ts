'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { loadHouseCatalog } from '@/lib/house/catalog'
import { subscribeChoices, type SourceChoice } from '@/lib/house/subscribe'
import { markSeen } from '@/lib/house/suggestions'
import { getEditionStore } from '@/lib/personalized/store'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

const MAX_OWN_SOURCES = 10
const OWN_CATEGORY = 'Mis fuentes'


// A pasted site address becomes its feed through Miniflux's own discovery, run as the reader.
const discover = async (token: string, url: string): Promise<null | string> => {
  const base = (process.env.MINIFLUX_URL || 'https://app.panfleto.com.mx').replace(/\/$/, '')
  try {
    const res = await fetch(`${base}/v1/discover`, {
      body: JSON.stringify({ url }),
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Auth-Token': token },
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    const found = (await res.json()) as { url?: string }[]
    return found.find((item) => item.url && /^https?:\/\//i.test(item.url))?.url ?? null
  } catch {
    return null
  }
}

export async function confirmSources(formData: FormData) {
  const reader = resolvePersonalizedReader((await cookies()).get(SESSION_COOKIE)?.value)
  if (!reader) redirect('/tu-edicion/conectar?volver=/bienvenida')

  // Ids only from the browser; URLs come from our own catalog, so the form can't subscribe anyone to anything.
  const ids = new Set(formData.getAll('feed').map((value) => Number(value)).filter(Number.isInteger))
  const catalog = await loadHouseCatalog().catch(() => [])
  const choices: SourceChoice[] = catalog.flatMap((category) =>
    category.feeds.filter((feed) => ids.has(feed.id)).map((feed) => ({ category: category.title, url: feed.feedUrl })),
  )

  const own = String(formData.get('own') || '')
    .split(/\s+/)
    .map((line) => line.trim())
    .filter((line) => /^https?:\/\/[^\s]+$/i.test(line))
    .slice(0, MAX_OWN_SOURCES)
  const discovered = await Promise.all(own.map((url) => discover(reader.key, url)))
  for (const url of discovered) if (url) choices.push({ category: OWN_CATEGORY, url })

  const outcome = await subscribeChoices(reader.key, choices)
  if (outcome === 'token') redirect('/tu-edicion/salir')
  if (outcome === 'unavailable') redirect('/bienvenida?error=caido')

  // Everything in today's catalog has now been offered: only sources added later count as new.
  await markSeen(
    getEditionStore(),
    reader.userId,
    catalog.flatMap((category) => category.feeds.map((feed) => feed.id)),
  ).catch(() => undefined)

  redirect(`/tu-edicion?bienvenida=${choices.length}`)
}
