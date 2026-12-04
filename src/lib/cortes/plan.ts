import { titleTokens, type Edition, type EditionStory } from '@/lib/personalized/ranking'

// The cortes: three editions a day and, when three newsrooms run the same story, an Alcance. This file decides
// what goes in one and how it reads on each network. Pure: no clock, no network, so the specs cover it.
//
// House rules (the owner's, 3 Dec 2026): name the outlet, always. One outlet is a story, three is an Alcance.
// None of the words in BANNED. Changed 4 Dec 2026: a corte goes out unless a person
// blocks it in time; a yes only sends it sooner.

export type Kind = 'alcance' | 'cierre' | 'matutina' | 'sobremesa'
export type Outlet = { feedId: number; name: string }
export type CorteItem = {
  entryId?: number
  outlets: Outlet[]
  sourceName: string
  sourceUrl: string
  title: string
}
export type Corte = {
  // Local Mexico City times, the form feeder reads: "2026-12-09 15:10".
  at: string
  createdAt: number
  // A block must arrive before this; after it a draft goes out on its own (settle).
  deadline: number
  decidedAt?: number
  id: string
  items: CorteItem[]
  kind: Kind
  status: 'approved' | 'draft' | 'rejected'
  texts: { instagram?: string; threads: string; x: string }
  warnings: string[]
  writtenBy: 'headlines' | 'model'
}

export const ZONE = 'America/Mexico_City'
export const NAMES: Record<Kind, string> = {
  alcance: 'Alcance',
  cierre: 'El cierre',
  matutina: 'La matutina',
  sobremesa: 'La sobremesa',
}
export const SLOTS: Array<{ at: string; items: number; kind: Exclude<Kind, 'alcance'>; min: number }> = [
  { at: '07:10', items: 3, kind: 'matutina', min: 3 },
  { at: '15:10', items: 5, kind: 'sobremesa', min: 4 },
  { at: '21:10', items: 2, kind: 'cierre', min: 2 },
]
const MINUTE = 60_000
// feeder knocks every ten minutes, so a draft is in the owner's hand 15 to 25 minutes before its hour.
export const LEAD_MS = 25 * MINUTE
// Just under two of feeder's visits, so the visit that closes the window is the one that takes it.
export const DECIDE_MS = 18 * MINUTE
export const ALCANCE_MAX_PER_DAY = 4
export const ALCANCE_MIN_OUTLETS = 3
const ALCANCE_FROM = '07:30'
const ALCANCE_TO = '22:30'
const ALCANCE_MAX_AGE_MS = 6 * 60 * MINUTE

// Boards and link lists repeat what newsrooms publish; they never count as an outlet.
const NOT_NEWSROOMS = new Set([
  'dev.to', 'hackernoon.com', 'mujico.org', 'reddit.com', 'slashdot.org', 'stackoverflow.blog',
  'techmeme.com', 'xkcd.com', 'ycombinator.com',
])
const BANNED = /\b(estalla\w*|arden?|desata\w*|imperdible\w*|no vas a creer|impactante\w*|brutal\w*)\b/i

export const hasBannedWord = (text: string) => BANNED.test(text)

// --- time, always as Mexico City reads it -------------------------------------------------------------------

export const localStamp = (ms: number) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      day: '2-digit', hour: '2-digit', hourCycle: 'h23', minute: '2-digit', month: '2-digit', timeZone: ZONE, year: 'numeric',
    })
      .formatToParts(new Date(ms))
      .map((part) => [part.type, part.value]),
  )
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}
export const stamp = (ms: number) => {
  const { day, time } = localStamp(ms)
  return `${day} ${time}`
}
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

// The slot whose draft is due now: from 25 minutes before its hour until its hour.
export const dueSlot = (now: number) => {
  const { time } = localStamp(now)
  return SLOTS.find((slot) => {
    const left = minutes(slot.at) - minutes(time)
    return left <= LEAD_MS / MINUTE && left > 0
  })
}
export const inAlcanceHours = (now: number) => {
  const { time } = localStamp(now)
  return time >= ALCANCE_FROM && time <= ALCANCE_TO
}

export const longDate = (day: string) =>
  new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC', weekday: 'long' }).format(
    new Date(`${day}T12:00:00Z`),
  ).replace(',', '')

// --- choosing ------------------------------------------------------------------------------------------------

export const allStories = (edition: Edition): EditionStory[] => {
  const seen = new Set<string>()
  return [...edition.front, ...(edition.corroborated || []), ...edition.sections.flatMap((s) => s.stories)]
    .filter((story) => (seen.has(story.url) ? false : (seen.add(story.url), true)))
    .sort((a, b) => b.score - a.score)
}

const OUTLET_NAMES: Array<[RegExp, string]> = [
  [/^nyt\b|new york times/i, 'NYT'],
  [/^bbc\b/i, 'BBC'],
  [/^el pa[ií]s\b/i, 'El País'],
  [/^expansi[oó]n\b/i, 'Expansión'],
  [/^nexos\b/i, 'Nexos'],
]
export const outletName = (title: string) =>
  OUTLET_NAMES.find(([pattern]) => pattern.test(title.trim()))?.[1] || title.replace(/\s+/g, ' ').trim()

export const outletsOf = (story: EditionStory): Outlet[] => {
  const names = new Set<string>()
  return (story.sourceFeeds || [])
    .filter((_, i) => !NOT_NEWSROOMS.has(story.sources[i] ?? ''))
    .map(({ feedId, title }) => ({ feedId, name: outletName(title) }))
    .filter(({ name }) => (names.has(name) ? false : (names.add(name), true)))
}

const SPANISH = new Set('el la los las de del en y que por para con un una su al se tras sin sobre es más'.split(' '))
export const looksSpanish = (title: string) => {
  const words = title.toLowerCase().match(/[a-záéíóúñü]+/g) || []
  return words.filter((w) => SPANISH.has(w)).length >= Math.max(2, Math.ceil(words.length / 8)) || /[ñ¿¡]/.test(title)
}

export const sameStory = (a: string, b: string) => {
  const left = titleTokens(a)
  const shared = [...titleTokens(b)].filter((token) => left.has(token)).length
  return shared >= 3 || (shared >= 2 && Math.min(left.size, titleTokens(b).size) <= 4)
}

const cleanTitle = (title: string) => title.replace(/\s+/g, ' ').trim().replace(/\.$/, '')

export const toItem = (story: EditionStory, title = story.title): CorteItem => ({
  entryId: story.id,
  outlets: outletsOf(story),
  sourceName: outletName(story.feedTitle),
  sourceUrl: story.url,
  title: cleanTitle(title),
})

// What the writer may choose from: told by a newsroom, not yet told today.
export const candidates = (edition: Edition, told: string[], limit = 45) =>
  allStories(edition)
    .filter((story) => /^https?:\/\//.test(story.url) && outletsOf(story).length > 0)
    .filter((story) => !told.some((title) => sameStory(title, story.title)))
    .slice(0, limit)

// The writer without a model: Spanish headlines exactly as published, most outlets first, one per outlet.
export const pickHeadlines = (pool: EditionStory[], kind: Kind, count: number): CorteItem[] => {
  const usable = pool
    .filter((story) => looksSpanish(story.title) && !hasBannedWord(story.title) && story.title.length <= 120)
    .sort((a, b) => outletsOf(b).length - outletsOf(a).length || b.score - a.score)
  const out: EditionStory[] = []
  const take = (from: EditionStory[], perOutlet: number) => {
    for (const story of from) {
      if (out.length >= count) return
      if (out.includes(story) || out.some((s) => sameStory(s.title, story.title))) continue
      const lead = outletName(story.feedTitle)
      if (out.filter((s) => outletName(s.feedTitle) === lead).length >= perOutlet) continue
      out.push(story)
    }
  }
  if (kind === 'cierre') {
    // The day's most told story, then one long thing to read.
    take(usable.slice(0, 1), 1)
    const long = usable.filter((s) => !out.includes(s)).sort((a, b) => b.readingTime - a.readingTime)
    take(long, 1)
  } else {
    take(usable, 1)
    take(usable, 2)
  }
  return out.map((story) => toItem(story))
}

export const pickAlcance = (edition: Edition, told: string[], now: number) =>
  allStories(edition)
    .filter((story) => outletsOf(story).length >= ALCANCE_MIN_OUTLETS)
    .filter((story) => now - new Date(story.publishedAt).getTime() <= ALCANCE_MAX_AGE_MS)
    .filter((story) => !told.some((title) => sameStory(title, story.title)))
    .sort((a, b) => outletsOf(b).length - outletsOf(a).length || b.score - a.score)[0]

// A number the sources never printed is the cheapest lie to catch. "24" in the title must be "24" in the source.
export const strayNumbers = (title: string, source: string) => {
  const digits = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/[.,]/g, ''))
  const known = new Set(digits(source))
  return digits(title).filter((n) => !known.has(n))
}

// --- wording -------------------------------------------------------------------------------------------------

export const listNames = (names: string[]) => {
  if (names.length < 2) return names.join('')
  const last = names[names.length - 1]
  return `${names.slice(0, -1).join(', ')} ${/^(i|hi)(?!e)/i.test(last) ? 'e' : 'y'} ${last}`
}
const sentence = (title: string) => (/[.?!…]$/.test(title) ? title : `${title}.`)
const COUNT = ['Cero', 'Un', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis']

// X counts any link as 23 characters.
export const X_LIMIT = 280
export const xLength = (text: string) => [...text.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length

export const corteUrl = (base: string, id: string, kind: Kind, source: string) =>
  `${base}/cortes/${id}?utm_source=${source}&utm_medium=social&utm_campaign=${kind === 'alcance' ? 'alcance' : 'cortes'}`

const body = (kind: Kind, day: string, items: CorteItem[], shown: number) => {
  const name = NAMES[kind]
  const lines = items.slice(0, shown).map((item) => sentence(item.title))
  if (kind === 'alcance') {
    return [`${name}. ${lines[0]}`, `Ya lo publican ${listNames(items[0].outlets.map((o) => o.name))}.`]
  }
  if (kind === 'cierre') {
    const many = items[0].outlets.length > 1 ? `Lo que más medios contaron hoy: ` : 'De hoy queda esto: '
    return [`${name}.`, `${many}${lines[0]}`, ...(lines[1] ? [`Para leer sin prisa: ${lines[1]}`] : [])]
  }
  return kind === 'matutina'
    ? [`${name}, ${longDate(day)}.`, lines.join('\n')]
    : [`${name}. ${COUNT[items.length] || items.length} temas${shown < items.length ? ', entre ellos' : ''}:`, lines.join('\n')]
}

// The fullest version that fits: first the sign-off goes, then the last lines.
export const socialText = ({ base, day, id, items, kind, limit, source }: {
  base: string; day: string; id: string; items: CorteItem[]; kind: Kind; limit: number; source: 'threads' | 'x'
}) => {
  const url = corteUrl(base, id, kind, source)
  const signOff = { alcance: '', cierre: 'Con eso puedes cerrar el día:', matutina: 'Quién lo publicó y dónde leerlo:', sobremesa: 'Escoge uno y pasa la sal:' }[kind]
  const length = source === 'x' ? xLength : (text: string) => [...text].length
  for (let shown = items.length; shown >= 1; shown--) {
    for (const last of signOff ? [signOff, ''] : ['']) {
      const text = [...body(kind, day, items, shown), last ? `${last}\n${url}` : url].join('\n\n')
      if (length(text) <= limit) return text
    }
  }
  return `${NAMES[kind]}.\n\n${url}`
}

export const instagramText = (items: CorteItem[]) =>
  [
    `${COUNT[items.length] || items.length} temas para la mesa de hoy.`,
    items.map((item) => `${sentence(item.title)} (${listNames(item.outlets.map((o) => o.name))})`).join('\n\n'),
    'Link en el perfil.',
    '#noticias #méxico #sobremesa',
  ].join('\n\n')

export const compose = ({ base, createdAt, items, kind, at, warnings = [], writtenBy }: {
  at: string; base: string; createdAt: number; items: CorteItem[]; kind: Kind; warnings?: string[]; writtenBy: Corte['writtenBy']
}): Corte => {
  const day = at.slice(0, 10)
  const id = kind === 'alcance' ? `${day}-alcance-${at.slice(11).replace(':', '')}` : `${day}-${kind}`
  const common = { base, day, id, items, kind }
  return {
    at, createdAt, deadline: createdAt + DECIDE_MS, id, items, kind, status: 'draft',
    texts: {
      ...(kind === 'sobremesa' ? { instagram: instagramText(items) } : {}),
      threads: socialText({ ...common, limit: 500, source: 'threads' }),
      x: socialText({ ...common, limit: X_LIMIT, source: 'x' }),
    },
    warnings, writtenBy,
  }
}

// The owner's edits. A text left as it was follows the edited headlines; one they touched is theirs, word for word.
export const applyEdits = (corte: Corte, base: string, edits: { texts: Partial<Corte['texts']>; titles: string[] }): Corte => {
  const items = corte.items
    .map((item, i) => ({ ...item, title: cleanTitle(edits.titles[i] ?? item.title) }))
    .filter((item) => item.title)
  if (items.length === 0) return corte
  const fresh = compose({ ...corte, base, items }).texts
  const same = (a?: string, b?: string) => (a ?? '').replace(/\r\n/g, '\n').trim() === (b ?? '').trim()
  const pick = (name: keyof Corte['texts']) => {
    const typed = edits.texts[name]
    return typed === undefined || same(typed, corte.texts[name]) ? fresh[name] : typed.replace(/\r\n/g, '\n').trim()
  }
  return {
    ...corte, items,
    texts: { ...(corte.texts.instagram ? { instagram: pick('instagram') } : {}), threads: pick('threads') || fresh.threads, x: pick('x') || fresh.x },
  }
}

// Silence is a yes: a draft nobody blocked before its deadline is approved, as of the deadline.
export const isDue = (corte: Corte, now: number) => corte.status === 'draft' && now > corte.deadline
export const settle = (corte: Corte, now: number): Corte =>
  isDue(corte, now) ? { ...corte, decidedAt: corte.deadline, status: 'approved' } : corte

// --- what feeder reads ---------------------------------------------------------------------------------------

export const FEED_DAY_MS = 24 * 60 * MINUTE
export const feedPosts = (cortes: Corte[], base: string, now: number) =>
  cortes
    .filter((corte) => corte.status === 'approved' && now - corte.createdAt < FEED_DAY_MS)
    .map((corte) => ({
      at: corte.at,
      channels: {
        threads: { text: corte.texts.threads },
        twitter: { text: corte.texts.x },
        ...(corte.texts.instagram
          ? {
              instagram: {
                images: [{
                  alt: `${NAMES[corte.kind]}: ${corte.items.map((item) => item.title).join('. ')}`.slice(0, 900),
                  url: `${base}/cortes/${corte.id}/instagram.jpg`,
                }],
                text: corte.texts.instagram,
              },
            }
          : {}),
      },
      // An hour after the decision closes it is old news, whatever was down.
      expires: stamp(corte.deadline + 60 * MINUTE),
      id: corte.id,
    }))
