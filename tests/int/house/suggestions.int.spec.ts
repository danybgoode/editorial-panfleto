import { describe, expect, it } from 'vitest'

import { normalizeFeedUrl, pickSuggestion } from '@/lib/house/suggestions'

const feed = (id: number, url: string) => ({ feedUrl: url, id, title: `F${id}` })
const catalog = [
  { feeds: [feed(1, 'https://a.mx/rss'), feed(2, 'https://b.mx/rss')], title: 'Economía' },
  { feeds: [feed(3, 'https://c.mx/rss'), feed(4, 'https://d.mx/rss'), feed(5, 'https://e.mx/rss')], title: 'Tecnología' },
]

describe('pickSuggestion', () => {
  it('suggests the category with the most unseen, unfollowed sources', () => {
    const got = pickSuggestion(catalog, ['http://D.mx/rss/'], new Set([1]))
    expect(got?.category).toBe('Tecnología')
    expect(got?.feeds.map((f) => f.id)).toEqual([3, 5])
  })

  it('suggests nothing when everything is seen or followed', () => {
    expect(pickSuggestion(catalog, ['https://a.mx/rss'], new Set([2, 3, 4, 5]))).toBeNull()
  })

  it('caps the list and counts the rest', () => {
    const big = [{ feeds: Array.from({ length: 8 }, (_, i) => feed(i + 10, `https://x.mx/${i}`)), title: 'Cultura' }]
    const got = pickSuggestion(big, [], new Set())
    expect(got?.feeds).toHaveLength(5)
    expect(got?.more).toBe(3)
  })

  it('treats scheme, case and trailing slash as the same feed', () => {
    expect(normalizeFeedUrl('HTTP://A.mx/rss/')).toBe(normalizeFeedUrl('https://a.mx/rss'))
  })
})
