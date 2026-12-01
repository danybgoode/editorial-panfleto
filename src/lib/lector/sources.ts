import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { minifluxFetchAs } from '@/lib/miniflux/client'
import type { ReaderEntry } from '@/lib/personalized/reader'
import { getArticleHref } from '@/utilities/editorial'

import type { RiverItem } from './river'

export const RIVER_LIMIT = 80

// The house river: the newsroom's published articles (each with its own page here) merged with the validated
// sources the redacción follows in Miniflux (champion327, read with HOUSE_MINIFLUX_KEY). Imported pieces
// wait as drafts for an editor, so the sources themselves are what keeps this river current; their rows link
// to the original publisher — the full in-site reader view is for signed-in readers.
const loadPublishedArticles = async (): Promise<RiverItem[]> => {
  const payload = await getPayload({ config: configPromise })
  const { docs } = await payload.find({
    collection: 'articles',
    depth: 0,
    limit: RIVER_LIMIT,
    overrideAccess: false,
    pagination: false,
    select: { headline: true, meta: { minifluxSourceTitle: true }, publishedAt: true, slug: true },
    sort: '-publishedAt',
  })

  return docs
    .filter((doc) => doc.slug && doc.headline && doc.publishedAt)
    .map((doc) => ({
      href: getArticleHref({ slug: doc.slug as string }),
      key: `a-${doc.id}`,
      publishedAt: doc.publishedAt as string,
      source: doc.meta?.minifluxSourceTitle || 'Panfleto',
      title: doc.headline as string,
    }))
}

const HOUSE_RIVER_TIMEOUT_MS = 8000

const loadHouseSources = async (): Promise<RiverItem[]> => {
  const key = process.env.HOUSE_MINIFLUX_KEY?.trim()
  if (!key) return []
  const params = new URLSearchParams({ direction: 'desc', limit: String(RIVER_LIMIT), order: 'published_at' })
  params.append('status', 'unread')
  params.append('status', 'read')
  const data = await minifluxFetchAs<{ entries?: ReaderEntry[] }>(key, `/entries?${params.toString()}`, {
    timeoutMs: HOUSE_RIVER_TIMEOUT_MS,
  })
  return (data.entries || [])
    .filter((entry) => entry.url && entry.title)
    .map((entry) => ({
      external: true,
      href: entry.url as string,
      key: `h-${entry.id}`,
      publishedAt: entry.published_at,
      source: entry.feed?.title || '',
      title: entry.title,
    }))
}

// Newest first across both; either half failing leaves the other (a down reader never empties the page).
export const mergeRivers = (...rivers: RiverItem[][]) =>
  rivers
    .flat()
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, RIVER_LIMIT)

export const loadHouseRiver = async (): Promise<RiverItem[]> => {
  const [articles, sources] = await Promise.allSettled([loadPublishedArticles(), loadHouseSources()])
  if (sources.status === 'rejected') {
    console.error('[lector] house sources failed', { message: String(sources.reason) })
  }
  return mergeRivers(
    articles.status === 'fulfilled' ? articles.value : [],
    sources.status === 'fulfilled' ? sources.value : [],
  )
}

const READER_RIVER_TIMEOUT_MS = 8000

// A signed-in reader's river: their own sources, newest first, read and unread, opened in the reader view.
// Throws MinifluxRequestError so the page can tell "your key was revoked" (401) from "panfleto is down".
export const loadReaderRiver = async (token: string): Promise<RiverItem[]> => {
  const params = new URLSearchParams({
    direction: 'desc',
    limit: String(RIVER_LIMIT),
    order: 'published_at',
  })
  params.append('status', 'unread')
  params.append('status', 'read')

  const data = await minifluxFetchAs<{ entries?: (ReaderEntry & { status?: string })[] }>(
    token,
    `/entries?${params.toString()}`,
    { timeoutMs: READER_RIVER_TIMEOUT_MS },
  )

  return (data.entries || []).map((entry) => ({
    href: `/tu-edicion/articulo/${entry.id}`,
    key: `e-${entry.id}`,
    publishedAt: entry.published_at,
    source: entry.feed?.title || '',
    title: entry.title || '(sin título)',
    unread: entry.status === 'unread',
  }))
}
