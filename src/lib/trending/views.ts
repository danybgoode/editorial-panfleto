import { getCounters } from '@/lib/kv/counters'

// Views of the newsroom's own articles, one bucket a day (kv.counters), for the Portada's top-news ranking.
const VIEW_KEY_PREFIX = 'news:views'
const VIEW_KEY_TTL_SECONDS = 60 * 60 * 24 * 3

export const isTrendingStoreConfigured = () => getCounters() !== null

export const getViewsKeyForDate = (date = new Date()) =>
  `${VIEW_KEY_PREFIX}:${date.toISOString().slice(0, 10)}`

export const getRecentViewsKeys = (days: number, now = new Date()) =>
  Array.from({ length: days }, (_, index) => {
    const date = new Date(now)
    date.setUTCDate(date.getUTCDate() - index)
    return getViewsKeyForDate(date)
  })

export const trackArticleView = async (articleId: number | string) => {
  const counters = getCounters()
  if (!counters) return { skipped: true }
  await counters.incr(getViewsKeyForDate(), String(articleId), VIEW_KEY_TTL_SECONDS)
  return { skipped: false }
}

export const getArticleViewCounts = async ({
  candidateLimit = 100,
  days = 2,
  now = new Date(),
}: {
  candidateLimit?: number
  days?: number
  now?: Date
} = {}) => (await getCounters()?.top(getRecentViewsKeys(days, now), candidateLimit)) ?? new Map<string, number>()

export const getArticleViewCount = async ({
  articleId,
  days = 1,
  now = new Date(),
}: {
  articleId: number | string
  days?: number
  now?: Date
}) => (await getCounters()?.score(getRecentViewsKeys(days, now), String(articleId))) ?? 0
