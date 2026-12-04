import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  applyEdits, candidates, compose, dueSlot, feedPosts, settle, hasBannedWord, listNames, looksSpanish, pickAlcance, pickHeadlines,
  strayNumbers, stamp, xLength, type CorteItem,
} from '@/lib/cortes/plan'
import { corteStore, isCorteId } from '@/lib/cortes/store'
import { decisionMessage, reviewKey, validReviewKey } from '@/lib/cortes/telegram'
import { readChoices, toItems, writeWithModel } from '@/lib/cortes/write'
import type { Edition, EditionStory } from '@/lib/personalized/ranking'
import { createMemoryStore } from '@/lib/personalized/store'

const BASE = 'https://panfleto.com.mx'
// 3 Dec 2026, 14:50 in Mexico City (UTC-6).
const NOW = Date.UTC(2026, 11, 3, 20, 50)

let n = 0
const story = (title: string, outlets: Array<[string, string]> = [['El Economista', 'eleconomista.com.mx']], over: Partial<EditionStory> = {}): EditionStory => {
  n += 1
  return {
    category: 'News', comments: 0, commentsUrl: '', excerpt: '', feedId: n, feedTitle: outlets[0][0], id: 1000 + n,
    publishedAt: new Date(NOW - 3_600_000).toISOString(), readingTime: 3, score: 1 / n,
    sourceFeeds: outlets.map(([name], i) => ({ feedId: n * 10 + i, title: name })), sources: outlets.map(([, domain]) => domain),
    title, url: `https://example.com/${n}`, ...over,
  }
}
const edition = (stories: EditionStory[]): Edition => ({
  clusterCount: 0, entryCount: stories.length, front: stories, generatedAt: '', sections: [], storyCount: stories.length,
})
const item = (title: string, names = ['Reforma', 'El Economista']): CorteItem => ({
  entryId: 7, outlets: names.map((name, i) => ({ feedId: i + 1, name })), sourceName: names[0], sourceUrl: `https://example.com/${title}`, title,
})
const five = ['Cuatro alcaldes del Edomex, detenidos en la Operación Enjambre', 'Sigue la contingencia ambiental en el Valle de México',
  'UBS cuenta 24 multimillonarios en México', 'Jensen Huang declara ante el Senado de Estados Unidos', 'Las muchas formas de entender una mentira'].map((t) => item(t))

describe('the hours', () => {
  it('opens a draft in the 25 minutes before its hour, and never after', () => {
    expect(dueSlot(NOW)?.kind).toBe('sobremesa')
    expect(dueSlot(NOW - 6 * 60_000)).toBeUndefined()
    expect(dueSlot(NOW + 20 * 60_000)).toBeUndefined()
    expect(dueSlot(Date.UTC(2026, 11, 3, 12, 46))?.kind).toBe('matutina')
    expect(stamp(NOW)).toBe('2026-12-03 14:50')
  })
})

describe('what goes in', () => {
  it('counts newsrooms, not boards', () => {
    const board = story('Aprueba el Senado la reforma de aguas nacionales', [['Reforma', 'reforma.com'], ['r/Mexico', 'reddit.com'], ['Hacker News', 'ycombinator.com']])
    const news = story('Nombran a nueva titular en el Banco de México', [['Reforma', 'reforma.com'], ['El País', 'elpais.com'], ['Expansión', 'expansion.mx']])
    expect(pickAlcance(edition([board]), [], NOW)).toBeUndefined()
    expect(pickAlcance(edition([board, news]), [], NOW)).toBe(news)
    expect(pickAlcance(edition([news]), ['Nueva titular en el Banco de México'], NOW)).toBeUndefined()
  })

  it('leaves out an old story, however many ran it', () => {
    const old = story('Nombran a nueva titular en el Banco de México', [['A', 'a.mx'], ['B', 'b.mx'], ['C', 'c.mx']], {
      publishedAt: new Date(NOW - 9 * 3_600_000).toISOString(),
    })
    expect(pickAlcance(edition([old]), [], NOW)).toBeUndefined()
  })

  it('without a model, uses Spanish headlines as published, most outlets first, and none of our banned words', () => {
    const pool = [
      story('Post-quantum cryptography is here'),
      story('Estalla la polémica por el presupuesto de la capital'),
      story('Detienen a cuatro alcaldes del Estado de México'),
      story('Sigue la contingencia ambiental en el Valle de México', [['Reforma', 'reforma.com'], ['El Economista', 'eleconomista.com.mx']]),
      story('La poesía de Tom Zé y las ideas de David Byrne', [['Letras Libres', 'letraslibres.com']]),
    ]
    const picked = pickHeadlines(candidates(edition(pool), []), 'matutina', 3).map((i) => i.title)
    expect(picked[0]).toBe('Sigue la contingencia ambiental en el Valle de México')
    expect(picked).toHaveLength(3)
    expect(picked.join()).not.toMatch(/quantum|Estalla/)
  })

  it('tells Spanish from English', () => {
    expect(looksSpanish('El empleo privado en Estados Unidos se aceleró en noviembre')).toBe(true)
    expect(looksSpanish('Two intact royal tombs discovered in Guatemalan jungle')).toBe(false)
  })

  it('knows its banned words', () => {
    expect(hasBannedWord('Arde la red')).toBe(true)
    expect(hasBannedWord('La ciudad de Ardenas')).toBe(false)
  })
})

describe('how it reads', () => {
  it('fits X, whole lines only, and always carries the link', () => {
    const corte = compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'model' })
    expect(xLength(corte.texts.x)).toBeLessThanOrEqual(280)
    expect(corte.texts.x).toContain(`${BASE}/cortes/2026-12-03-sobremesa?utm_source=x&utm_medium=social&utm_campaign=cortes`)
    expect(corte.texts.x.startsWith('La sobremesa. Cinco temas, entre ellos:\n\nCuatro alcaldes')).toBe(true)
    expect([...corte.texts.threads].length).toBeLessThanOrEqual(500)
    expect(corte.texts.threads).toContain('Escoge uno y pasa la sal:')
    expect(corte.texts.instagram).toContain('(Reforma y El Economista)')
  })

  it('an Alcance names who already runs it and counts as its own campaign', () => {
    const corte = compose({ at: '2026-12-03 14:50', base: BASE, createdAt: NOW, items: [item('Noruega cambia al comité', ['NYT', 'BBC', 'The Guardian'])], kind: 'alcance', writtenBy: 'model' })
    expect(corte.id).toBe('2026-12-03-alcance-1450')
    expect(isCorteId(corte.id)).toBe(true)
    expect(corte.texts.x).toContain('Alcance. Noruega cambia al comité.\n\nYa lo publican NYT, BBC y The Guardian.')
    expect(corte.texts.x).toContain('utm_campaign=alcance')
    expect(corte.texts.instagram).toContain('Ya lo publican NYT, BBC y The Guardian.')
  })

  it('joins names in Spanish', () => {
    expect(listNames(['Reforma', 'Infobae'])).toBe('Reforma e Infobae')
  })

  it('rewrites the texts they left alone when a headline changes, and keeps the one they typed', () => {
    const corte = compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'model' })
    const edited = applyEdits(corte, BASE, {
      texts: { instagram: corte.texts.instagram?.replace(/\n/g, '\r\n'), threads: 'Lo mío', x: corte.texts.x },
      titles: ['Otro titular', '', ...five.slice(2).map((i) => i.title)],
    })
    expect(edited.items).toHaveLength(4)
    expect(edited.texts.x).toContain('Cuatro temas:\n\nOtro titular.')
    expect(edited.texts.instagram).toContain('Otro titular.')
    expect(edited.texts.threads).toBe('Lo mío')
  })
})

describe('the model', () => {
  const pool = [
    story('Norway removes Nobel committee chair', [['NYT', 'nytimes.com']], { excerpt: 'The ruling party voted 12 to 3.' }),
    story('Norway ousts head of Nobel committee', [['BBC News', 'BBC']]),
    story('UBS cuenta 24 multimillonarios en México'),
  ]

  it('chooses and words; outlets and links stay ours', () => {
    const choices = readChoices('```json\n{"historias":[{"ids":[0,1],"titular":"Noruega quita a quien presidía el Comité Nobel de la Paz"},{"ids":[99],"titular":"Una historia que no existe en la lista"}]}\n```')
    const { items, warnings } = toItems(choices!, pool, 3)
    expect(items).toHaveLength(1)
    expect(items[0].outlets.map((o) => o.name)).toEqual(['NYT', 'BBC'])
    expect(items[0].sourceUrl).toBe(pool[0].url)
    expect(warnings[0]).toContain('junta 2 notas')
  })

  it('flags a number the source never printed', () => {
    expect(strayNumbers('UBS cuenta 42 multimillonarios', 'UBS cuenta 24 multimillonarios')).toEqual(['42'])
    expect(strayNumbers('Son 1,200 casas', 'Son 1.200 casas')).toEqual([])
    expect(toItems([{ ids: [2], titular: 'UBS cuenta 42 multimillonarios en México' }], pool, 1).warnings[0]).toContain('42')
  })

  it('drops a banned word and an unreadable answer', () => {
    expect(toItems([{ ids: [2], titular: 'Estalla la riqueza en México según UBS' }], pool, 1).items).toEqual([])
    expect(readChoices('No puedo ayudar con eso')).toBeNull()
  })

  it('is optional: no credit means headlines, not an error', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 402 })))
    expect(await writeWithModel({ count: 1, kind: 'alcance', pool, token: 't' })).toBeNull()
    expect(await writeWithModel({ count: 1, kind: 'alcance', pool })).toBeNull()
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('who lets it out', () => {
  it('feeds only what got a yes, in the form feeder reads', () => {
    const corte = compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'headlines' })
    expect(feedPosts([corte, { ...corte, status: 'rejected' }], BASE, NOW)).toEqual([])
    const [post] = feedPosts([{ ...corte, status: 'approved' }], BASE, NOW)
    expect(post).toMatchObject({ at: '2026-12-03 15:10', expires: '2026-12-03 16:08', id: '2026-12-03-sobremesa' })
    expect(Object.keys(post.channels).sort()).toEqual(['instagram', 'threads', 'twitter'])
    expect(post.channels.instagram?.images?.[0].url).toBe(`${BASE}/cortes/2026-12-03-sobremesa/instagram.jpg`)
    expect(feedPosts([{ ...corte, status: 'approved' }], BASE, NOW + 25 * 3_600_000)).toEqual([])
  })

  it('lets a draft out once nobody blocked it in time, and never a blocked one', async () => {
    const corte = compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'headlines' })
    const late = corte.deadline + 1
    expect(settle(corte, corte.deadline)).toBe(corte)
    expect(settle(corte, late)).toMatchObject({ decidedAt: corte.deadline, status: 'approved' })
    expect(settle({ ...corte, status: 'rejected' }, late).status).toBe('rejected')
    expect(feedPosts([corte], BASE, corte.deadline)).toEqual([])

    const store = corteStore(createMemoryStore())
    await store.add(corte)
    const blocked = { ...corte, id: '2026-12-03-cierre', kind: 'cierre' as const }
    await store.add(blocked)
    const stale = await store.recent(10)
    await store.put({ ...blocked, status: 'rejected' })
    const { cortes, settled } = await store.settle(stale, late)
    expect(settled.map((c) => c.id)).toEqual([corte.id])
    expect((await store.get(corte.id))?.status).toBe('approved')
    expect((await store.get(blocked.id))?.status).toBe('rejected')
    expect(feedPosts(cortes, BASE, late).map((p) => p.id)).toEqual([corte.id])
  })

  it('the key opens one corte only, and nothing without a secret', () => {
    const key = reviewKey('2026-12-03-sobremesa', 's'.repeat(32))
    expect(validReviewKey('2026-12-03-sobremesa', key, 's'.repeat(32))).toBe(true)
    expect(validReviewKey('2026-12-03-cierre', key, 's'.repeat(32))).toBe(false)
    expect(validReviewKey('2026-12-03-sobremesa', '', '')).toBe(false)
  })

  it('keeps cortes newest first, each once', async () => {
    const store = corteStore(createMemoryStore())
    const a = compose({ at: '2026-12-03 07:10', base: BASE, createdAt: NOW, items: five.slice(0, 3), kind: 'matutina', writtenBy: 'headlines' })
    const b = compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'headlines' })
    await store.add(a)
    await store.add(b)
    await store.add(b)
    expect((await store.recent(10)).map((c) => c.id)).toEqual([b.id, a.id])
    expect(await store.get('../../etc')).toBeNull()
  })
})

describe('saying it back', () => {
  it('confirms a yes with the page, the networks and the hour', () => {
    const corte = { ...compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'headlines' }), status: 'approved' as const }
    const msg = decisionMessage(corte, NOW)
    expect(msg).toContain('✅ Panfleto · La sobremesa aprobado')
    expect(msg).toContain('/cortes/2026-12-03-sobremesa')
    expect(msg).toContain('Sale en X, Threads, Instagram a las 15:10')
    expect(decisionMessage(corte, NOW + 30 * 60_000)).toContain('en unos 10 minutos')
    expect(decisionMessage(corte, NOW, { auto: true })).toContain('sale solo: nadie lo bloqueó')
    expect(decisionMessage({ ...corte, status: 'rejected' }, NOW)).toContain('bloqueado, no se publica')
    expect(decisionMessage({ ...corte, status: 'rejected' }, NOW)).not.toContain('Buffer')
    expect(decisionMessage({ ...corte, status: 'rejected' }, NOW, { wasApproved: true })).toContain('bórralo allá')
  })
})
