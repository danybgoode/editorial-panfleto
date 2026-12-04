import { minifluxFetchAs, type MinifluxFeed } from '@/lib/miniflux/client'

import { sectionLabel } from '@/lib/taxonomy'

import { getHouseKey } from './edition'

// The source catalog (Panfleto consolidation P4): every feed the redacción follows in its Miniflux account
// (champion327), grouped by category. One list serves three places: the public /fuentes page, the house
// edition's source links, and the sign-up picker a new reader confirms or edits.

export type CatalogFeed = { feedUrl: string; id: number; siteUrl?: string; title: string }
export type CatalogCategory = { feeds: CatalogFeed[]; title: string }

// Pure: Miniflux feeds into sorted categories (Spanish collation), each feed sorted by title. A feed with no
// usable feed URL can't be subscribed to, so it isn't offered.
export const groupCatalog = (feeds: MinifluxFeed[]): CatalogCategory[] => {
  const byCategory = new Map<string, CatalogFeed[]>()
  for (const feed of feeds) {
    if (!feed.feed_url || !/^https?:\/\//i.test(feed.feed_url)) continue
    // Spanish section names, and "Culture" and "Cultura" are one group (lib/taxonomy).
    const category = sectionLabel(feed.category?.title?.trim() || 'Otros')
    const list = byCategory.get(category) ?? []
    list.push({ feedUrl: feed.feed_url, id: feed.id, siteUrl: feed.site_url, title: feed.title || feed.feed_url })
    byCategory.set(category, list)
  }
  const collator = new Intl.Collator('es', { sensitivity: 'base' })
  return [...byCategory.entries()]
    .map(([title, list]) => ({ feeds: list.sort((a, b) => collator.compare(a.title, b.title)), title }))
    .sort((a, b) => collator.compare(a.title, b.title))
}

export const loadHouseCatalog = async (): Promise<CatalogCategory[]> => {
  const key = getHouseKey()
  if (!key) return []
  const feeds = await minifluxFetchAs<MinifluxFeed[]>(key, '/feeds', { timeoutMs: 8000 })
  return groupCatalog(feeds)
}
