import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  applyEdits, candidates, compose, dueSlot, feedPosts, settle, hasBannedWord, listNames, looksSpanish, pickAlcance, pickHeadlines,
  strayNumbers, stamp, toItem, toldBy, xLength, type CorteItem,
} from '@/lib/cortes/plan'
import { corteStore, isCorteId } from '@/lib/cortes/store'
import { askForYes, decisionMessage, digestMessage, reviewKey, tellDecision, validReviewKey } from '@/lib/cortes/telegram'
import { cleanHeadline, isNews, shorten } from '@/lib/cortes/headline'
import type { Provider } from '@/lib/cortes/llm'
import { readTitles, reviewRewrite, writeHeadlines } from '@/lib/cortes/write'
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

  it('chooses the most-told stories in either language, never a banned word or what isn\'t news', () => {
    const pool = [
      story('9to5Mac Daily: December 4, 2026 – Apple plans'),
      story('Estalla la polémica por el presupuesto de la capital'),
      story('Detienen a cuatro alcaldes del Estado de México'),
      story('Sigue la contingencia ambiental en el Valle de México', [['Reforma', 'reforma.com'], ['El Economista', 'eleconomista.com.mx']]),
      story('La poesía de Tom Zé y las ideas de David Byrne', [['Letras Libres', 'letraslibres.com']]),
    ]
    const picked = pickHeadlines(candidates(edition(pool), []), 'matutina', 3).map((i) => i.title)
    expect(picked[0]).toBe('Sigue la contingencia ambiental en el Valle de México')
    expect(picked).toHaveLength(3)
    expect(picked.join()).not.toMatch(/Daily|Estalla/)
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

describe('the headline engine', () => {
  it('takes off what feeds leave on a headline, and nothing else', () => {
    expect(cleanHeadline('Chrome will stop trusting popular HTTPS certificates | Ars Technica')).toBe('Chrome will stop trusting popular HTTPS certificates')
    expect(cleanHeadline('LIVE: Markets slide as OpenAI misses targets.')).toBe('Markets slide as OpenAI misses targets')
    expect(cleanHeadline('698. Is Happiness the Wrong Goal?')).toBe('Is Happiness the Wrong Goal?')
    expect(cleanHeadline('Biden - Trump debate draws record audience')).toBe('Biden - Trump debate draws record audience')
    expect(cleanHeadline('Sube el peso frente al dólar - El Economista', 'El Economista')).toBe('Sube el peso frente al dólar')
    expect(cleanHeadline('Trump&#x27;s AI rebrand   sets off a gold rush')).toBe('Trump’s AI rebrand sets off a gold rush')
  })

  it('shortens at a clause, never mid-word', () => {
    const long = 'El Foro Económico Mundial elige a Christine Lagarde como su nueva presidenta, en una votación que duró toda la noche en Davos'
    expect(shorten(long)).toBe('El Foro Económico Mundial elige a Christine Lagarde como su nueva presidenta')
    expect(shorten('a '.repeat(80)).endsWith('…')).toBe(true)
  })

  it('knows what is not news', () => {
    expect(isNews('Chocolate caliente: El secreto para conseguir una espuma abundante')).toBe(false)
    expect(isNews('9to5Mac Daily: December 4, 2026 – Apple’s agentic plans')).toBe(false)
    expect(isNews('Dan prisión preventiva a Alcaldesa de Valle de Bravo')).toBe(true)
  })
})

describe('a story told once', () => {
  const bolton = story('John Bolton sentenced to six months in prison for mishandling classified information', [['NYT', 'nytimes.com'], ['FT', 'ft.com'], ['The Guardian', 'theguardian.com']])
  const spanish = { ...toItem(bolton), title: 'John Bolton, condenado a seis meses de prisión por manejo indebido de documentos' }
  const told = compose({ at: '2026-12-03 14:30', base: BASE, createdAt: NOW - 600_000, items: [spanish], kind: 'alcance', writtenBy: 'model' })

  it('is recognised after its headline was put in Spanish, also when another outlet leads it', () => {
    expect(pickAlcance(edition([bolton]), [], NOW)?.url).toBe(bolton.url)
    expect(pickAlcance(edition([bolton]), toldBy([told]), NOW)).toBeUndefined()
    expect(pickAlcance(edition([{ ...bolton, url: 'https://ft.com/b' }]), toldBy([told]), NOW)).toBeUndefined()
    expect(candidates(edition([bolton]), toldBy([told]))).toEqual([])
  })

  it('never reaches the networks twice, even if it was drafted twice', () => {
    const again = compose({ at: '2026-12-03 14:50', base: BASE, createdAt: NOW, items: [spanish], kind: 'alcance', writtenBy: 'model' })
    const yes = [again, told].map((corte) => ({ ...corte, status: 'approved' as const }))
    expect(feedPosts(yes, BASE, NOW).map((post) => post.id)).toEqual([told.id])
  })
})

describe('the writer', () => {
  const chosen = [item('John Bolton sentenced to six months in prison for mishandling classified information', ['NYT', 'FT', 'The Guardian']), item('UBS cuenta 24 multimillonarios en México')]
  const provider = (label: string): Provider => ({ label, model: 'm', token: 't', url: `https://${label}.example/v1` })
  const answer = (titulares: string[]) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ titulares }) } }] }), { status: 200 })

  it('reads one title per headline, or nothing', () => {
    expect(readTitles('```json\n{"titulares":["Uno largo de verdad aquí", "Dos"]}\n```', 2)).toEqual(['Uno largo de verdad aquí', 'Dos'])
    expect(readTitles('{"titulares":["solo uno"]}', 2)).toBeNull()
    expect(readTitles('No puedo ayudar con eso', 1)).toBeNull()
  })

  it('refuses a rewrite that adds a number, loses names, shouts or stays in English', () => {
    const original = 'John Bolton sentenced to six months in prison for mishandling classified information'
    expect(reviewRewrite('John Bolton, condenado a seis meses de prisión por mal manejo de información clasificada', original)).toBeNull()
    expect(reviewRewrite('UBS cuenta 42 multimillonarios en México', 'UBS cuenta 24 multimillonarios en México')).toContain('42')
    expect(reviewRewrite('Condenan a un exfuncionario a prisión por filtrar secretos', original)).toContain('nombres')
    expect(reviewRewrite('¡Estalla el escándalo de Bolton y sus secretos!', original)).toBe('tono')
    expect(reviewRewrite('John Bolton sentenced to six months in prison', original)).toBe('sigue en inglés')
  })

  it('falls through the providers and keeps the published headline where a rewrite fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://down')
        ? new Response('{}', { status: 429 })
        : answer(['John Bolton, condenado a seis meses de prisión por mal manejo de información clasificada', 'UBS cuenta 42 multimillonarios en México']),
    )
    vi.stubGlobal('fetch', fetch)
    const written = await writeHeadlines(chosen, { list: [provider('down'), provider('up')] })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(written.provider).toBe('up')
    expect(written.items[0].title).toContain('condenado a seis meses')
    expect(written.items[0].outlets.map((o) => o.name)).toEqual(['NYT', 'FT', 'The Guardian'])
    expect(written.items[1].title).toBe('UBS cuenta 24 multimillonarios en México')
    expect(written.warnings[0]).toContain('42')
  })

  it('is optional: no provider, or none answering, means the published headlines', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    expect((await writeHeadlines(chosen, { list: [] })).items).toEqual(chosen)
    const none = await writeHeadlines(chosen, { list: [provider('a'), provider('b')] })
    expect(none.items).toEqual(chosen)
    expect(none.provider).toBeNull()
  })

  it('flags a number the source never printed', () => {
    expect(strayNumbers('UBS cuenta 42 multimillonarios', 'UBS cuenta 24 multimillonarios')).toEqual(['42'])
    expect(strayNumbers('Son 1,200 casas', 'Son 1.200 casas')).toEqual([])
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

describe('one message per corte, and quiet', () => {
  const sobremesa = () => compose({ at: '2026-12-03 15:10', base: BASE, createdAt: NOW, items: five, kind: 'sobremesa', writtenBy: 'headlines' })
  const telegram = () => {
    vi.stubEnv('TELEGRAM_REPORTS_BOT_TOKEN', 't')
    vi.stubEnv('TELEGRAM_REPORTS_CHAT_ID', 'c')
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true, result: { message_id: 77 } }))
    vi.stubGlobal('fetch', fetch)
    const calls = () => fetch.mock.calls.map(([url, init]) => ({ body: JSON.parse(String(init?.body)), method: url.split('/').pop() }))
    return calls
  }
  afterEach(() => vi.unstubAllEnvs())

  it('buzzes for the editions only, and hands back the message id', async () => {
    const calls = telegram()
    expect(await askForYes(sobremesa())).toBe(77)
    await askForYes({ ...sobremesa(), id: '2026-12-03-alcance-1600', kind: 'alcance' })
    expect(calls().map((c) => c.body.disable_notification)).toEqual([false, true])
  })

  it('edits the draft into the decision instead of sending another', async () => {
    const calls = telegram()
    const corte = { ...sobremesa(), status: 'approved' as const, telegram: { messageId: 77 } }
    await tellDecision(corte, { auto: true })
    expect(calls()).toMatchObject([{ body: { message_id: 77 }, method: 'editMessageText' }])
    expect(calls()[0].body.text).toContain('Los links aparecen aquí')
    await tellDecision({ ...corte, status: 'rejected' }, { wasApproved: true })
    expect(calls().slice(1).map((c) => c.method)).toEqual(['editMessageText', 'sendMessage'])
    expect(calls()[2].body.text).toContain('Buffer')
  })

  it('says it anew when the draft never reached Telegram, or the edit is refused', async () => {
    const calls = telegram()
    await tellDecision({ ...sobremesa(), status: 'approved' }, { auto: true })
    expect(calls()).toMatchObject([{ body: { disable_notification: false }, method: 'sendMessage' }])
    await tellDecision({ ...sobremesa(), id: '2026-12-03-alcance-1600', kind: 'alcance', status: 'approved' }, { auto: true })
    expect(calls()[1]).toMatchObject({ body: { disable_notification: true }, method: 'sendMessage' })
    vi.stubGlobal('fetch', vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith('editMessageText') ? Response.json({ description: 'message to edit not found', ok: false }, { status: 400 }) : Response.json({ ok: true, result: { message_id: 78 } }),
    ))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await tellDecision({ ...sobremesa(), status: 'approved', telegram: { messageId: 77 } }, { auto: true })
    const fetch = vi.mocked(globalThis.fetch)
    expect(fetch.mock.calls.map(([url]) => String(url).split('/').pop())).toEqual(['editMessageText', 'sendMessage'])
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body)).disable_notification).toBe(true)
  })

  it('tells feeder which message to write the links into', () => {
    const corte = { ...sobremesa(), status: 'approved' as const }
    expect(feedPosts([corte], BASE, NOW)[0]).not.toHaveProperty('notify')
    const [post] = feedPosts([{ ...corte, telegram: { messageId: 77 } }], BASE, NOW)
    expect(post.notify?.message_id).toBe(77)
    expect(post.notify?.text).toContain('📣 Panfleto · La sobremesa ya salió')
    expect(post.notify?.text).toContain(`${BASE}/cortes/2026-12-03-sobremesa`)
  })

  it('sums the day up in one message, in the order it happened', async () => {
    const am = { ...compose({ at: '2026-12-03 07:10', base: BASE, createdAt: NOW, items: five.slice(0, 3), kind: 'matutina', writtenBy: 'headlines' }), status: 'approved' as const }
    const pm = { ...sobremesa(), status: 'rejected' as const }
    const msg = digestMessage('2026-12-03', [am, pm], [{ at: '13:10', name: 'Lo mejor de la sección', reason: 'no hubo historias.' }], BASE)
    expect(msg).toContain('Salieron 1 de 2; 1 no salieron.')
    const lines = msg.split('\n').filter((l) => /^(✅|↩️|⏭️)/.test(l))
    expect(lines.map((l) => l.split(' ')[1])).toEqual(['07:10', '13:10', '15:10'])
    expect(msg).toContain(`${BASE}/cortes`)

    const store = corteStore(createMemoryStore())
    await store.addSkip('2026-12-03', { at: '13:10', name: 'x', reason: 'y' })
    await store.addSkip('2026-12-03', { at: '18:10', name: 'x', reason: 'z' })
    expect((await store.skips('2026-12-03')).map((s) => s.at)).toEqual(['13:10', '18:10'])
    expect(await store.skips('2026-12-04')).toEqual([])
  })
})
