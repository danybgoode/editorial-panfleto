import { normalizeFeedUrl } from '@/lib/house/suggestions'
import { minifluxFetchAs, minifluxSend, type MinifluxFeed } from '@/lib/miniflux/client'

// Sources the owner asked for, added once to the redacción's account. Once: a source they later remove stays removed.
export const WANTED = [
  { category: 'Business', url: 'https://expansion.mx/rss' },
  { category: 'News', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/mexico/portada' },
  { category: 'Culture', url: 'https://www.nexos.com.mx/?feed=rss2' },
]
export const WANTED_FLAG = 'fuentes-2026-12-03'

export const addWantedSources = async (key: string) => {
  const [feeds, categories] = await Promise.all([
    minifluxFetchAs<MinifluxFeed[]>(key, '/feeds', { timeoutMs: 8000 }),
    minifluxFetchAs<Array<{ id: number; title: string }>>(key, '/categories', { timeoutMs: 8000 }),
  ])
  const have = new Set(feeds.map((feed) => normalizeFeedUrl(feed.feed_url || '')))
  for (const { category, url } of WANTED) {
    if (have.has(normalizeFeedUrl(url))) continue
    const id = categories.find((c) => c.title === category)?.id
    if (!id) throw new Error(`no category ${category}`)
    await minifluxSend(key, '/feeds', { category_id: id, feed_url: url })
  }
}
