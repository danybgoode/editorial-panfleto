import { describe, expect, it } from 'vitest'

import type { Edition, EditionStory } from '@/lib/personalized/ranking'
import { mostRead, readId } from '@/lib/reads'

const story = (n: number, category = 'Noticias', feedId = n): EditionStory => ({
  category, comments: 0, commentsUrl: '', excerpt: '', feedId, feedTitle: `F${feedId}`, publishedAt: '', readingTime: 3,
  score: 1 / n, sources: ['x.example'], title: `Historia ${n}`, url: `https://x.example/${n}`,
})
const a = story(1)
const b = story(2, 'Cultura')
const c = story(3)
const edition: Edition = {
  clusterCount: 0, corroborated: [c], entryCount: 3, front: [a], generatedAt: '',
  sections: [{ category: 'Noticias', stories: [a] }, { category: 'Cultura', stories: [b] }], storyCount: 3,
}

describe('lo más leído', () => {
  it('counts a story by its canonical address', () => {
    expect(readId('https://X.example/1/?utm_source=x')).toBe(readId('https://x.example/1'))
  })

  it('ranks the edition by reads, needs two, and can keep to one scope', () => {
    const reads = new Map([[readId(a.url), 5], [readId(b.url), 9], [readId(c.url), 1]])
    expect(mostRead(edition, reads).map((s) => [s.title, s.reads])).toEqual([['Historia 2', 9], ['Historia 1', 5]])
    expect(mostRead(edition, reads, { where: (s) => s.category === 'Noticias' }).map((s) => s.title)).toEqual(['Historia 1'])
    expect(mostRead(edition, new Map())).toEqual([])
  })
})
