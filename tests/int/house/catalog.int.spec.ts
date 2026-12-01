import { describe, expect, it } from 'vitest'

import { groupCatalog } from '@/lib/house/catalog'

describe('groupCatalog', () => {
  it('groups by category in Spanish order, sorts feeds, and drops feeds without a usable URL', () => {
    const catalog = groupCatalog([
      { category: { id: 2, title: 'Tecnología' }, feed_url: 'https://b.example/rss', id: 2, title: 'Beta' },
      { category: { id: 1, title: 'Economía' }, feed_url: 'https://e.example/rss', id: 3, title: 'Eco' },
      { category: { id: 2, title: 'Tecnología' }, feed_url: 'https://a.example/rss', id: 1, title: 'alfa' },
      { feed_url: 'https://o.example/rss', id: 4, title: 'Suelto' },
      { category: { id: 2, title: 'Tecnología' }, feed_url: 'javascript:alert(1)', id: 5, title: 'Malo' },
    ])
    expect(catalog.map((c) => c.title)).toEqual(['Economía', 'Otros', 'Tecnología'])
    expect(catalog[2].feeds.map((f) => f.title)).toEqual(['alfa', 'Beta'])
  })
})
