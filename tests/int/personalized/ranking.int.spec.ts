// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  decodeEntities,
  publisherOf,
  rankEdition,
  type SlimEntry,
} from '@/lib/personalized/ranking'

// Sprint 3.1 (fluxonline personalized-edition): v1 ranks as the spike ran it.

const NOW = Date.UTC(2026, 8, 16, 12)
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString()

let nextId = 1
const entry = (overrides: Partial<SlimEntry>): SlimEntry => {
  const id = nextId++
  return {
    categoryTitle: 'News',
    commentsUrl: '',
    contentLength: 100,
    excerpt: '',
    feedId: id,
    feedTitle: `Feed ${id}`,
    id,
    publishedAt: hoursAgo(1),
    readingTime: 1,
    siteUrl: `https://site${id}.example`,
    title: `Headline ${['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel'][id % 8]} ${id}x${id}`,
    url: `https://site${id}.example/story/${id}`,
    ...overrides,
  }
}

const rank = (entries: SlimEntry[], hnComments: Record<string, number> = {}) =>
  rankEdition({ entries, hnComments, now: NOW })

describe('corroboration counts publishers, not feeds', () => {
  it('opens parsed text and the HN discussion from separate entries without changing the cluster score', () => {
    const discussion = entry({
      commentsUrl: 'https://news.ycombinator.com/item?id=987',
      contentLength: 5000,
      readableLength: 140,
      proseParagraphs: 0,
      excerpt: 'A preview',
      siteUrl: 'https://news.ycombinator.com',
      title: 'A significant finding about browser rendering',
      url: 'https://example.com/story',
    })
    const article = entry({
      contentLength: 2300,
      readableLength: 2100,
      proseParagraphs: 8,
      excerpt: 'The reported article.',
      siteUrl: 'https://example.com',
      title: discussion.title,
      url: discussion.url,
    })
    const [story] = rank([discussion, article], { [String(discussion.id)]: 42 }).front
    expect(story.id).toBe(article.id)
    expect(story.excerpt).toBe('The reported article.')
    expect(story.commentsUrl).toBe(discussion.commentsUrl)
    expect(story.comments).toBe(42)
    expect(story.sources).toEqual(['example.com', 'ycombinator.com'])
    expect(story.score).toBeCloseTo(0.5 ** (1 / 6) * (1 + Math.log10(43) / 2) * 1.5)
  })
  it('does not let two feeds from one publisher corroborate each other', () => {
    const bbcWorld = entry({
      feedTitle: 'BBC News - World',
      siteUrl: 'https://www.bbc.co.uk/news/world',
      title: 'Dutch rail network hit by suspected sabotage attack',
    })
    const bbcTop = entry({
      feedTitle: 'BBC News',
      siteUrl: 'https://www.bbc.com/news',
      title: 'Dutch rail network hit by suspected sabotage attack',
      url: 'https://www.bbc.com/news/other-url',
    })

    const [story] = rank([bbcWorld, bbcTop]).front
    expect(rank([bbcWorld, bbcTop]).front).toHaveLength(1)
    expect(story.sources).toEqual(['BBC'])
    expect(story.score).toBeCloseTo(0.5 ** (1 / 6))
  })

  it('does corroborate across two publishers, and shows the story once with both listed', () => {
    const bbc = entry({
      siteUrl: 'https://www.bbc.co.uk/news',
      title: 'Dutch rail network hit by suspected sabotage attack',
    })
    const guardian = entry({
      siteUrl: 'https://www.theguardian.com/world',
      title: 'Suspected sabotage attack hits Dutch rail network',
    })

    const edition = rank([bbc, guardian])
    expect(edition.front).toHaveLength(1)
    expect(edition.front[0].id).toBeDefined()
    expect(edition.front[0].sources).toEqual(['BBC', 'theguardian.com'])
    expect(edition.front[0].score).toBeCloseTo(0.5 ** (1 / 6) * 1.5)
    expect(edition.clusterCount).toBe(1)
  })

  it('treats subdomains of one newsroom as one publisher', () => {
    expect(publisherOf({ siteUrl: 'https://rss.nytimes.com/services' })).toBe('NYT')
    expect(publisherOf({ siteUrl: 'https://www.eleconomista.com.mx/' })).toBe('eleconomista.com.mx')
  })
})

describe('the v1 score and quotas', () => {
  it('ranks a corroborated older story above a merely recent one, and weighs HN comments', () => {
    const recent = entry({
      publishedAt: hoursAgo(0.1),
      title: 'Theatre review of a new play in London',
    })
    const a = entry({
      publishedAt: hoursAgo(1),
      siteUrl: 'https://elpais.com',
      title: 'Morena define candidatura para Zacatecas hoy',
    })
    const b = entry({
      publishedAt: hoursAgo(1),
      siteUrl: 'https://reforma.com',
      title: 'Morena define hoy candidatura para Zacatecas',
    })
    const c = entry({
      publishedAt: hoursAgo(1),
      siteUrl: 'https://proceso.com.mx',
      title: 'Zacatecas: Morena define candidatura hoy',
    })
    const hn = entry({
      commentsUrl: 'https://news.ycombinator.com/item?id=1',
      publishedAt: hoursAgo(4),
      title: 'Show HN: a tiny text editor',
    })

    const front = rank([recent, a, b, c, hn], { [String(hn.id)]: 285 }).front
    expect(front[0].sources).toHaveLength(3)
    expect(front[0].score).toBeCloseTo(0.5 ** (1 / 6) * 2)
    expect(front[1].comments).toBe(285)
    expect(front[1].score).toBeCloseTo(0.5 ** (4 / 6) * (1 + Math.log10(286) / 2))
    expect(front[2].title).toBe('Theatre review of a new play in London')
  })

  it('allows at most one story per feed and three per category on the front, two per feed in a section', () => {
    const noisy = Array.from({ length: 5 }, (_, index) =>
      entry({
        feedId: 900,
        feedTitle: 'El Economista',
        publishedAt: hoursAgo(index * 0.1),
        title: `Nota económica distinta ${index} sobre mercados ${'abcde'[index]}`,
      }),
    )
    const tech = [
      'Rust compiler release',
      'Browser engine benchmark',
      'Database index tuning',
      'Kernel scheduler patch',
      'Terminal emulator fonts',
    ].map((title) => entry({ categoryTitle: 'Tech', title }))

    const edition = rank([...noisy, ...tech])
    const frontFeeds = edition.front.map((story) => story.feedTitle)
    expect(frontFeeds.filter((feed) => feed === 'El Economista')).toHaveLength(1)
    expect(edition.front.filter((story) => story.category === 'Tecnología')).toHaveLength(3)
    expect(edition.front).toHaveLength(4)

    const news = edition.sections.find((section) => section.category === 'Noticias')
    expect(news?.stories.filter((story) => story.feedTitle === 'El Economista')).toHaveLength(2)
    const shown = [...edition.front, ...edition.sections.flatMap((section) => section.stories)].map(
      (s) => s.url,
    )
    expect(new Set(shown).size).toBe(shown.length)
  })
})

describe('input the feeds can get wrong', () => {
  it('does not let a future or unparseable date pin a story to the top', () => {
    const future = entry({
      publishedAt: new Date(NOW + 48 * 3_600_000).toISOString(),
      title: 'Clock ahead story',
    })
    const broken = entry({ publishedAt: 'not a date', title: 'Broken date story' })
    const recent = entry({ publishedAt: hoursAgo(0.5), title: 'Ordinary recent story' })

    const front = rank([future, broken, recent]).front
    expect(front[0].score).toBeLessThanOrEqual(1)
    expect(front.map((s) => s.title).at(-1)).toBe('Broken date story')
  })

  it('decodes only real entity names', () => {
    expect(decodeEntities('Q&amp;A &constructor; &#8217;')).toBe('Q&A &constructor; \u2019')
  })
})

describe('the redesigned front: source links, the multi-source band and the discussion rail', () => {
  it('names one feed per publisher, so every outlet on a story links to its own page', () => {
    const bbc = entry({
      feedTitle: 'BBC News',
      siteUrl: 'https://www.bbc.co.uk/news',
      title: 'Coastal towns brace for the strongest storm in a decade',
    })
    const guardian = entry({
      feedTitle: 'The Guardian',
      siteUrl: 'https://www.theguardian.com/world',
      title: 'Strongest storm in a decade: coastal towns brace',
    })

    const [story] = rank([bbc, guardian]).front
    expect(story.feedId).toBe(story.id === bbc.id ? bbc.feedId : guardian.feedId)
    expect(story.sourceFeeds).toEqual([
      { feedId: bbc.feedId, title: 'BBC News' },
      { feedId: guardian.feedId, title: 'The Guardian' },
    ])
  })

  it('fills the band with multi-source stories the front left out, and never shows one twice', () => {
    // Eight single-source stories fill the front first; the clustered one scores lower, being older.
    const singles = Array.from({ length: 8 }, (_, index) =>
      entry({ categoryTitle: ['News', 'Tech', 'Science'][index % 3], publishedAt: hoursAgo(0.5) }),
    )
    const a = entry({ publishedAt: hoursAgo(30), siteUrl: 'https://a.example', title: 'Ministers agree a new budget for the national rail network' })
    const b = entry({ publishedAt: hoursAgo(30), siteUrl: 'https://b.example', title: 'New budget for the national rail network agreed by ministers' })

    const edition = rank([...singles, a, b])
    const band = edition.corroborated || []
    expect(band.map((story) => story.sources.length)).toEqual([2])
    const elsewhere = [...edition.front, ...edition.sections.flatMap((section) => section.stories)]
    expect(elsewhere.some((story) => story.url === band[0].url)).toBe(false)
  })

  it('ranks the discussion rail by comments and leaves out the lead story', () => {
    const lead = entry({ commentsUrl: 'https://news.ycombinator.com/item?id=1', publishedAt: hoursAgo(0) })
    const quiet = entry({ commentsUrl: 'https://news.ycombinator.com/item?id=2', publishedAt: hoursAgo(8) })
    const busy = entry({ commentsUrl: 'https://news.ycombinator.com/item?id=3', publishedAt: hoursAgo(9) })
    const none = entry({ publishedAt: hoursAgo(1) })

    const edition = rank([lead, quiet, busy, none], {
      [String(lead.id)]: 900,
      [String(quiet.id)]: 4,
      [String(busy.id)]: 300,
    })
    expect(edition.front[0].id).toBe(lead.id)
    expect((edition.discussed || []).map((story) => story.id)).toEqual([busy.id, quiet.id])
  })
})
