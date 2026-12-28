// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { GET } from '@/app/(frontend)/tu-edicion/impresa/route'
import { buildPrintEdition, printOrder } from '@/lib/personalized/print'
import type { Edition, EditionStory } from '@/lib/personalized/ranking'
import type { ReaderArticle } from '@/lib/personalized/reader'

const story = (id: number, category = 'México', over: Partial<EditionStory> = {}): EditionStory => ({
  category,
  comments: 0,
  commentsUrl: '',
  excerpt: '',
  feedTitle: `Feed ${id}`,
  id,
  publishedAt: '',
  readingTime: 1,
  score: 1,
  sources: [],
  title: `Story ${id}`,
  url: `https://example.com/${id}`,
  ...over,
})

const edition: Edition = {
  clusterCount: 1,
  corroborated: [story(3, 'Mundo', { sourceFeeds: [{ feedId: 1, title: 'BBC' }, { feedId: 2, title: 'El País' }] })],
  discussed: [story(9, 'Tecnología', { comments: 40 }), story(2)],
  entryCount: 9,
  front: [story(1), story(2)],
  generatedAt: '',
  sections: [
    { category: 'México', stories: [story(4), story(5), story(6)] },
    { category: 'Mundo', stories: [story(7, 'Mundo')] },
  ],
  storyCount: 9,
}

const article = (id: number, over: Partial<ReaderArticle> = {}): ReaderArticle => ({
  categoryTitle: '',
  content: `<p>${id}</p>`,
  feedTitle: '',
  id,
  isThin: false,
  publishedAt: '',
  readingTime: 2,
  status: 'unread',
  title: '',
  url: `https://example.com/${id}`,
  ...over,
})

const build = (over: Partial<Parameters<typeof buildPrintEdition>[0]> = {}) =>
  buildPrintEdition({ builtAt: 0, edition, fetchArticle: async (id) => article(id), ...over })

describe('the printed edition', () => {
  it('takes the front, then the signals, then the sections in turn', () => {
    expect(printOrder(edition).map((s) => s.id)).toEqual([1, 2, 3, 9, 4, 7, 5, 6])
  })

  it('places every printed story exactly once and keeps the lists', async () => {
    const print = await build()
    expect(print.front).toEqual([1, 2])
    expect(print.agreement).toEqual([3])
    expect(print.conversation).toEqual([9, 2])
    expect(print.sections).toEqual([
      { category: 'México', ids: [4, 5, 6] },
      { category: 'Mundo', ids: [7] },
      { category: 'Tecnología', ids: [9] },
    ])
    const placed = [...print.front, ...print.agreement, ...print.sections.flatMap((s) => s.ids)]
    expect([...placed].sort()).toEqual(print.articles.map((a) => a.id).sort())
    expect(print.articles.find((a) => a.id === 3)?.sources).toEqual(['BBC', 'El País'])
  })

  it('leaves out finished stories and fills their place, never past the maximum', async () => {
    const print = await build({
      fetchArticle: async (id) => article(id, { status: id === 1 ? 'read' : 'unread' }),
      max: 3,
    })
    expect(print.articles.map((a) => a.id)).toEqual([2, 3, 9])
    expect(print.front).toEqual([2])
  })

  it('survives one lost story, but reports losing all of them', async () => {
    const lost = await build({
      fetchArticle: async (id) => {
        if (id === 2) throw new Error('gone')
        return article(id)
      },
    })
    expect(lost.articles).toHaveLength(7)
    await expect(build({ fetchArticle: async () => Promise.reject(new Error('down')) })).rejects.toThrow('down')
  })

  it('stops going to publishers once the time is spent', async () => {
    let now = 0
    const asked: boolean[] = []
    const many = { ...edition, sections: [{ category: 'México', stories: Array.from({ length: 12 }, (_, i) => story(20 + i)) }] }
    await build({
      clock: () => now,
      edition: many,
      fetchArticle: async (id, { storedOnly }) => {
        asked.push(storedOnly)
        now = 31_000
        return article(id)
      },
    })
    expect(asked.slice(0, 8).every((stored) => !stored)).toBe(true)
    expect(asked.slice(8).length).toBeGreaterThan(0)
    expect(asked.slice(8).every(Boolean)).toBe(true)
  })
})

describe('GET /tu-edicion/impresa', () => {
  const KEY = 'a'.repeat(64)
  const call = (headers: Record<string, string> = {}) =>
    GET(new NextRequest('https://panfleto.com.mx/tu-edicion/impresa?max=5', { headers }))

  beforeEach(() => {
    vi.stubEnv('EDITORIAL_PERSONALIZED_ENABLED', 'true')
    vi.stubEnv('EDITORIAL_SESSION_SECRET', 's'.repeat(32))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('is absent with the flag off, and asks nobody', async () => {
    vi.stubEnv('EDITORIAL_PERSONALIZED_ENABLED', 'false')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await call({ 'x-auth-token': KEY })).status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses a missing key and one Miniflux refuses, but not during an outage', async () => {
    expect((await call()).status).toBe(401)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    expect((await call({ 'x-auth-token': KEY })).status).toBe(401)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
    expect((await call({ 'x-auth-token': KEY })).status).toBe(502)
  })

  it("prints the key's own edition, uncached", async () => {
    const entry = {
      content: `<p>${'Una historia larga. '.repeat(150)}</p>`,
      feed: { category: { title: 'News' }, site_url: 'https://uno.example.com', title: 'Uno' },
      feed_id: 1,
      id: 11,
      published_at: new Date(Date.now() - 3_600_000).toISOString(),
      status: 'unread',
      title: 'Una historia',
      url: 'https://uno.example.com/11',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        expect(new Headers(init?.headers).get('x-auth-token')).toBe(KEY)
        if (url.endsWith('/me')) return Response.json({ id: 77, username: 'u' })
        if (url.endsWith('/entries/11')) return Response.json(entry)
        return Response.json({ entries: [entry] })
      }),
    )
    const response = await call({ 'x-auth-token': KEY })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    const print = await response.json()
    expect(print.front).toEqual([11])
    expect(print.articles[0].content).toContain('Una historia larga')
    expect(JSON.stringify(print)).not.toContain(KEY)
  })
})
