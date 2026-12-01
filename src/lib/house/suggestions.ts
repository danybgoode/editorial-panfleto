import { minifluxFetchAs, type MinifluxFeed } from '@/lib/miniflux/client'
import type { EditionStore } from '@/lib/personalized/store'

import type { CatalogCategory, CatalogFeed } from './catalog'

// "3 fuentes nuevas en Tecnología" (Panfleto consolidation P4/P5): when the redacción adds sources, a reader
// is told, never subscribed silently. A source is suggested once: it is "seen" when the reader adds it,
// dismisses it, or when it was already in the catalog the first time we looked (so an existing reader isn't
// handed the whole catalog as "new").

export type Suggestion = { category: string; feeds: CatalogFeed[]; more: number }

const SEEN_TTL_SECONDS = 60 * 60 * 24 * 400
const MAX_SUGGESTED = 5

export const seenKey = (userId: number, environment = process.env.VERCEL_ENV || 'development') =>
  `panfleto:fuentes-vistas:${environment}:${userId}`

// Comparable form of a feed URL: scheme, case and a trailing slash don't make a different feed.
export const normalizeFeedUrl = (url: string) =>
  url.trim().toLowerCase().replace(/^http:\/\//, 'https://').replace(/\/+$/, '')

// Pure: the category with the most new sources, and those sources (up to MAX_SUGGESTED).
export const pickSuggestion = (
  catalog: CatalogCategory[],
  subscribedUrls: string[],
  seen: Set<number>,
): Suggestion | null => {
  const subscribed = new Set(subscribedUrls.map(normalizeFeedUrl))
  let best: Suggestion | null = null
  for (const category of catalog) {
    const fresh = category.feeds.filter((feed) => !seen.has(feed.id) && !subscribed.has(normalizeFeedUrl(feed.feedUrl)))
    if (fresh.length === 0) continue
    const total = fresh.length
    if (!best || total > best.feeds.length + best.more) {
      best = { category: category.title, feeds: fresh.slice(0, MAX_SUGGESTED), more: Math.max(0, total - MAX_SUGGESTED) }
    }
  }
  return best
}

const readSeen = async (store: EditionStore, userId: number): Promise<null | Set<number>> => {
  const raw = await store.get(seenKey(userId)).catch(() => null)
  if (!raw) return null
  try {
    return new Set((JSON.parse(raw) as unknown[]).filter((id): id is number => Number.isInteger(id)))
  } catch {
    return null
  }
}

export const markSeen = async (store: EditionStore, userId: number, ids: number[]) => {
  const seen = (await readSeen(store, userId)) ?? new Set<number>()
  for (const id of ids) seen.add(id)
  await store.set(seenKey(userId), JSON.stringify([...seen]), SEEN_TTL_SECONDS)
}

export const loadSuggestion = async ({
  catalog,
  store,
  token,
  userId,
}: {
  catalog: CatalogCategory[]
  store: EditionStore
  token: string
  userId: number
}): Promise<Suggestion | null> => {
  if (catalog.length === 0) return null
  const seen = await readSeen(store, userId)
  if (!seen) {
    // First look: everything in today's catalog counts as known.
    await markSeen(store, userId, catalog.flatMap((category) => category.feeds.map((feed) => feed.id)))
    return null
  }
  const feeds = await minifluxFetchAs<MinifluxFeed[]>(token, '/feeds', { timeoutMs: 5000 })
  return pickSuggestion(
    catalog,
    feeds.map((feed) => feed.feed_url || '').filter(Boolean),
    seen,
  )
}
