import { describe, expect, it } from 'vitest'

import { groupCatalog } from '@/lib/house/catalog'
import { AUTO_HIDE_OVERLAP, catalogOverlap, houseBandStories, parseHouseLayer } from '@/lib/house/layer'
import { preselectedSections } from '@/lib/house/signals'
import type { Edition, EditionStory } from '@/lib/personalized/ranking'
import { localizeEdition, sectionAliasRedirects, sectionHref, sectionLabel, sectionOf } from '@/lib/taxonomy'

const story = (title: string, category = 'News', url = `https://x.example/${encodeURIComponent(title)}`): EditionStory => ({
  category, comments: 0, commentsUrl: '', excerpt: '', feedTitle: 'X', publishedAt: '2026-12-04T12:00:00Z', readingTime: 3,
  score: 1, sources: ['x.example'], title, url,
})
const edition = (front: EditionStory[], sections: Edition['sections'] = []): Edition => ({
  clusterCount: 0, entryCount: front.length, front, generatedAt: '2026-12-04T12:00:00Z', sections, storyCount: front.length,
})

describe('the one taxonomy', () => {
  it('names feed categories in Spanish, in either language, and keeps unknown ones', () => {
    expect(sectionLabel('News')).toBe('Noticias')
    expect(sectionLabel('tech')).toBe('Tecnología')
    expect(sectionLabel('Tecnología')).toBe('Tecnología')
    expect(sectionLabel('Reddit')).toBe('Foros')
    expect(sectionOf('Culture').slug).toBe(sectionOf('Cultura').slug)
    expect(sectionLabel('Gastronomía')).toBe('Gastronomía')
    expect(sectionHref('Tech')).toBe('/sections/tecnologia')
  })

  it('redirects the old English addresses and never a slug to itself', () => {
    const redirects = sectionAliasRedirects()
    expect(redirects).toContainEqual({ from: 'news', to: 'noticias' })
    expect(redirects).toContainEqual({ from: 'tech', to: 'tecnologia' })
    expect(redirects.every(({ from, to }) => from !== to)).toBe(true)
  })

  it('relabels a stored edition and merges sections that are one', () => {
    const local = localizeEdition(
      edition([story('a', 'Tech')], [
        { category: 'Culture', stories: [story('b', 'Culture')] },
        { category: 'News', stories: [story('c'), story('d'), story('e')] },
        { category: 'Cultura', stories: [story('f', 'Cultura')] },
      ]),
    )
    expect(local.front[0].category).toBe('Tecnología')
    expect(local.sections.map((s) => s.category)).toEqual(['Noticias', 'Cultura'])
    expect(local.sections[1].stories.map((s) => s.title)).toEqual(['b', 'f'])
    expect(localizeEdition(local)).toEqual(local)
  })

  it('groups the catalog under Spanish names', () => {
    const catalog = groupCatalog([
      { category: { id: 1, title: 'Culture' }, feed_url: 'https://a.example/rss', id: 1, title: 'A' },
      { category: { id: 2, title: 'Cultura' }, feed_url: 'https://b.example/rss', id: 2, title: 'B' },
    ])
    expect(catalog).toHaveLength(1)
    expect(catalog[0].title).toBe('Cultura')
  })

  it('counts reading signals saved under the old name', () => {
    expect([...preselectedSections(['Tecnología', 'Cultura'], { Tech: 2 })]).toEqual(['Tecnología'])
  })
})

describe('the Edición Panfleto band', () => {
  const catalog = [{ feeds: [1, 2, 3, 4, 5].map((id) => ({ feedUrl: `https://f${id}.example/rss`, id, title: `F${id}` })), title: 'Noticias' }]
  const house = edition([story('Uno sobre bancos centrales hoy'), story('Dos sobre la lluvia en Oaxaca'), story('Tres sobre el tren maya')])

  it('reads the cookie as auto unless the reader chose', () => {
    expect(parseHouseLayer(undefined)).toBe('auto')
    expect(parseHouseLayer('0')).toBe('off')
    expect(parseHouseLayer('1')).toBe('on')
  })

  it('measures how much of the house catalog the reader follows', () => {
    expect(catalogOverlap(catalog, ['http://f1.example/rss/', 'https://f2.example/rss'])).toBeCloseTo(0.4)
    expect(catalogOverlap([], ['https://f1.example/rss'])).toBe(0)
  })

  it('hides in auto mode when the reader kept the recommended sources, unless they asked for it', () => {
    const own = edition([story('Otra cosa completamente distinta')])
    expect(houseBandStories({ house, mode: 'auto', overlap: AUTO_HIDE_OVERLAP, own })).toEqual([])
    expect(houseBandStories({ house, mode: 'on', overlap: 1, own })).toHaveLength(3)
    expect(houseBandStories({ house, mode: 'off', overlap: 0, own })).toEqual([])
  })

  it('drops what the reader already has, and is no band with fewer than two left', () => {
    const own = edition([house.front[0], story('Dos sobre la lluvia en Oaxaca, según la BBC', 'News', 'https://bbc.example/x')])
    expect(houseBandStories({ house, mode: 'auto', overlap: 0, own })).toEqual([])
    const some = edition([house.front[0]])
    expect(houseBandStories({ house, mode: 'auto', overlap: 0, own: some }).map((s) => s.title)).toEqual([
      'Dos sobre la lluvia en Oaxaca',
      'Tres sobre el tren maya',
    ])
  })
})
