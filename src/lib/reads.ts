import { canonicalURL, type Edition, type EditionStory } from '@/lib/personalized/ranking'
import { redisPipeline } from '@/lib/trending/redis'

// "Lo más leído en Panfleto": first-party reads of edition stories. A story is counted by its canonical URL (the
// same story has a different entry id in each reader's account), once per browser per day, by a beacon the
// article page sends after the reader has had it open for a while (ReadBeacon). Kept two days.
const TTL_SECONDS = 60 * 60 * 24 * 2
const TOP = 300
export const MIN_READS = 2
export const MOST_READ_SIZE = 5

const environment = () => process.env.VERCEL_ENV || 'development'
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const keyFor = (day: string) => `panfleto:leido:${environment()}:${day}`

export const readId = (url: string) => {
  const text = canonicalURL(url)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0
  return hash.toString(36)
}

export const recordRead = async (url: string, now = Date.now()) => {
  const key = keyFor(dayOf(now))
  await redisPipeline([
    ['ZINCRBY', key, 1, readId(url)],
    ['EXPIRE', key, TTL_SECONDS],
  ])
}

// Reads over the last day and the one before (so a story read last night still counts this morning).
export const loadReads = async (now = Date.now()): Promise<Map<string, number>> => {
  try {
    const keys = [keyFor(dayOf(now)), keyFor(dayOf(now - 86_400_000))]
    const results = await redisPipeline<Array<number | string>>(keys.map((key) => ['ZREVRANGE', key, 0, TOP - 1, 'WITHSCORES']))
    const reads = new Map<string, number>()
    for (const { result } of results) {
      for (let i = 0; result && i < result.length; i += 2) {
        reads.set(String(result[i]), (reads.get(String(result[i])) || 0) + Number(result[i + 1] || 0))
      }
    }
    return reads
  } catch (error) {
    console.error('[leido] reads unavailable', { message: String(error) })
    return new Map()
  }
}

// Pure: the edition's most-read stories, optionally within one scope (a section, or one source's stories).
export const mostRead = (
  edition: Edition,
  reads: Map<string, number>,
  { limit = MOST_READ_SIZE, where = () => true }: { limit?: number; where?: (story: EditionStory) => boolean } = {},
) => {
  const seen = new Set<string>()
  return [...edition.front, ...(edition.corroborated || []), ...edition.sections.flatMap((section) => section.stories)]
    .filter((story) => (seen.has(story.url) ? false : (seen.add(story.url), true)))
    .filter(where)
    .map((story) => ({ reads: reads.get(readId(story.url)) || 0, story }))
    .filter(({ reads: count }) => count >= MIN_READS)
    .sort((a, b) => b.reads - a.reads || b.story.score - a.story.score)
    .slice(0, limit)
    .map(({ reads: count, story }) => ({ ...story, reads: count }))
}
