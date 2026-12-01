import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { minifluxFetchAs } from '@/lib/miniflux/client'
import type { ReaderEntry } from '@/lib/personalized/reader'
import { getArticleHref } from '@/utilities/editorial'

import type { RiverItem } from './river'

export const RIVER_LIMIT = 80

// The house river: every published article, newest first. Originals from the newsroom and pieces imported
// from the validated sources (champion327) both live in Payload, each with a full article page.
export const loadHouseRiver = async (): Promise<RiverItem[]> => {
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
