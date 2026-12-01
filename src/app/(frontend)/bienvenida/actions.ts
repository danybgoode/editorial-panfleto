'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { loadHouseCatalog } from '@/lib/house/catalog'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

const MAX_OWN_SOURCES = 10
const OWN_CATEGORY = 'Mis fuentes'

type Choice = { category: string; url: string }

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
  const choices: Choice[] = catalog.flatMap((category) =>
    category.feeds.filter((feed) => ids.has(feed.id)).map((feed) => ({ category: category.title, url: feed.feedUrl })),
  )

  const own = String(formData.get('own') || '')
    .split(/\s+/)
    .map((line) => line.trim())
    .filter((line) => /^https?:\/\/[^\s]+$/i.test(line))
    .slice(0, MAX_OWN_SOURCES)
  const discovered = await Promise.all(own.map((url) => discover(reader.key, url)))
  for (const url of discovered) if (url) choices.push({ category: OWN_CATEGORY, url })

  if (choices.length > 0) {
    const endpoint = process.env.ACCOUNTS_URL?.trim().replace(/\/session$/, '/subscribe')
    const key = process.env.ACCOUNTS_CONNECTOR_KEY?.trim()
    if (endpoint && key) {
      const res = await fetch(endpoint, {
        body: JSON.stringify({ feeds: choices, token: reader.key }),
        cache: 'no-store',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
      }).catch((error) => {
        console.error('[bienvenida] subscribe unreachable', { message: String(error) })
        return null
      })
      if (res?.status === 401) redirect('/tu-edicion/salir')
      if (!res?.ok) redirect('/bienvenida?error=caido')
    }
  }

  redirect(`/tu-edicion?bienvenida=${choices.length}`)
}
