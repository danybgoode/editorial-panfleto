import { titleTokens, type Edition, type EditionStory } from '@/lib/personalized/ranking'
import { sameSection, sectionSlug } from '@/lib/taxonomy'

import { cleanHeadline, isNews } from './headline'

// The cortes: three editions a day and, when three newsrooms run the same story, an Alcance. This file decides
// what goes in one and how it reads on each network. Pure: no clock, no network, so the specs cover it.
//
// House rules (the owner's, 3 Dec 2026): name the outlet, always. One outlet is a story, three is an Alcance.
// Added 4 Dec 2026: twice a day, the best of one section ("Lo mejor de Tecnología"), chosen by pickSection.
// None of the words in BANNED. Changed 4 Dec 2026: a corte goes out unless a person
// blocks it in time; a yes only sends it sooner.

export type Kind = 'alcance' | 'cierre' | 'matutina' | 'seccion' | 'sobremesa'
export type Outlet = { feedId: number; name: string }
export type CorteItem = {
  entryId?: number
  // The headline as published: the title may be a Spanish rewrite, which no longer matches its own source.
  original?: string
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
  // The Instagram reel rendered for it (lib/reels), and which version of the corte it shows.
  reel?: { hash: string; key: string; template: string }
  // The section of a 'seccion' corte, as the site names it ("Tecnología").
  section?: string
  status: 'approved' | 'draft' | 'rejected'
  // The one Telegram message this corte lives in (lib/cortes/telegram.ts): edited, never sent again.
  telegram?: { messageId: number }
  texts: { instagram?: string; threads: string; x: string }
  warnings: string[]
  writtenBy: 'headlines' | 'model'
}

export const ZONE = 'America/Mexico_City'
export const NAMES: Record<Kind, string> = {
  alcance: 'Alcance',
  cierre: 'El cierre',
  matutina: 'La matutina',
  seccion: 'Lo mejor de la sección',
  sobremesa: 'La sobremesa',
}

// What a corte is called wherever it is shown: "Lo mejor de Cultura" for a section, the edition's name otherwise.
export const corteName = (corte: Pick<Corte, 'kind' | 'section'>) =>
  corte.kind === 'seccion' && corte.section ? `Lo mejor de ${corte.section}` : NAMES[corte.kind]
export const SLOTS: Array<{ at: string; items: number; kind: Exclude<Kind, 'alcance'>; min: number }> = [
  { at: '07:10', items: 3, kind: 'matutina', min: 3 },
  // 13:10, not 12:10: La galera (a written campaign) takes 12:10–12:40 on the same channels.
  { at: '13:10', items: 3, kind: 'seccion', min: 3 },
  { at: '15:10', items: 5, kind: 'sobremesa', min: 4 },
  { at: '18:10', items: 3, kind: 'seccion', min: 3 },
  { at: '21:10', items: 2, kind: 'cierre', min: 2 },
]
// Editions have one id a day; sections two, so theirs carries the hour.
export const slotId = (day: string, slot: { at: string; kind: Kind }) =>
  slot.kind === 'seccion' ? `${day}-seccion-${slot.at.replace(':', '')}` : `${day}-${slot.kind}`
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

// What these cortes already told, in every form a story can be recognised by: its headline as we wrote it, as it was
// published, and its address. Comparing only our Spanish rewrite with an English original told one story three times.
export const toldBy = (cortes: Corte[]) =>
  cortes.flatMap((corte) => corte.items.flatMap((item) => [item.title, item.sourceUrl, ...(item.original ? [item.original] : [])]))
export const wasTold = (told: string[], story: { title: string; url: string }) =>
  told.some((text) => (/^https?:/.test(text) ? text === story.url : sameStory(text, story.title)))

const cleanTitle = (title: string) => title.replace(/\s+/g, ' ').trim().replace(/\.$/, '')

export const toItem = (story: EditionStory, title?: string): CorteItem => ({
  entryId: story.id,
  original: story.title,
  outlets: outletsOf(story),
  sourceName: outletName(story.feedTitle),
  sourceUrl: story.url,
  // A writer's headline is taken as written (cleaned); the published one goes through the engine (headline.ts).
  title: title ? cleanTitle(title) : cleanHeadline(story.title, story.feedTitle),
})

// What the writer may choose from: told by a newsroom, not yet told today.
export const candidates = (edition: Edition, told: string[], limit = 45) =>
  allStories(edition)
    .filter((story) => /^https?:\/\//.test(story.url) && outletsOf(story).length > 0)
    .filter((story) => !wasTold(told, story))
    .slice(0, limit)

// The deterministic choice: published headlines through the engine (headline.ts), in their own language (owner,
// 4 Dec 2026: English is fine; write.ts may put them in Spanish). Most outlets first, then a plain statement ahead
// of a question or a quote, then the edition's own score; one per outlet. What isn't news is never chosen.
// Language is not a criterion: preferring Spanish put an interview quote at the top of Noticias (4 Dec eval).
const isPlain = (title: string) => !/^[¿"“«]|[?]\s*$|^[^:]{2,40}:\s*[“"«]/.test(title.trim())
export const pickHeadlines = (pool: EditionStory[], kind: Kind, count: number): CorteItem[] => {
  const usable = pool
    .filter((story) => isNews(story.title) && !hasBannedWord(story.title))
    .sort(
      (a, b) =>
        outletsOf(b).length - outletsOf(a).length ||
        Number(isPlain(b.title)) - Number(isPlain(a.title)) ||
        b.score - a.score,
    )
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
    .filter((story) => !wasTold(told, story))
    .sort((a, b) => outletsOf(b).length - outletsOf(a).length || b.score - a.score)[0]

// --- the section of the day ----------------------------------------------------------------------------------

// A section earns a post with enough stories from enough newsrooms; the same one rests for a few days, and on
// weekends the lighter sections get a push. Never the catch-alls.
export const SECTION_MIN_STORIES = 4
export const SECTION_MIN_OUTLETS = 3
export const SECTION_REST_DAYS = 3
const NEVER_SECTIONS = new Set(['otros', 'foros'])
const WEEKEND_SECTIONS = new Set(['cultura', 'ciencia', 'viajes', 'deportes'])
const DAY_MS = 24 * 60 * MINUTE

const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())

export const pickSection = (edition: Edition, recent: Corte[], now: number) => {
  const { day } = localStamp(now)
  const today = new Date(`${day}T12:00:00Z`).getTime()
  const rested = new Set(
    recent
      .filter((c) => c.kind === 'seccion' && c.section)
      .filter((c) => (today - new Date(`${c.at.slice(0, 10)}T12:00:00Z`).getTime()) / DAY_MS < SECTION_REST_DAYS)
      .map((c) => sectionSlug(c.section || '')),
  )
  const weekend = isWeekend(day)
  const options = edition.sections
    .filter((section) => !NEVER_SECTIONS.has(sectionSlug(section.category)) && !rested.has(sectionSlug(section.category)))
    .map((section) => {
      const seen = new Set<string>()
      const stories = [...section.stories, ...(edition.corroborated || []).filter((s) => sameSection(s.category, section.category))]
        .filter((story) => /^https?:\/\//.test(story.url) && outletsOf(story).length > 0)
        .filter((story) => (seen.has(story.url) ? false : (seen.add(story.url), true)))
      const outlets = new Set(stories.flatMap((story) => outletsOf(story).map((o) => o.name)))
      const boost = weekend && WEEKEND_SECTIONS.has(sectionSlug(section.category)) ? 1.5 : 1
      return { category: section.category, outlets: outlets.size, score: (stories.length + outlets.size) * boost, stories }
    })
    .filter((option) => option.stories.length >= SECTION_MIN_STORIES && option.outlets >= SECTION_MIN_OUTLETS)
    .sort((a, b) => b.score - a.score)
  return options[0] ? { category: options[0].category, stories: options[0].stories } : null
}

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
  `${base}/cortes/${id}?utm_source=${source}&utm_medium=social&utm_campaign=${kind === 'alcance' ? 'alcance' : kind === 'seccion' ? 'secciones' : 'cortes'}`

const body = (kind: Kind, day: string, items: CorteItem[], shown: number, name: string) => {
  const lines = items.slice(0, shown).map((item) => sentence(item.title))
  if (kind === 'alcance') {
    return [`${name}. ${lines[0]}`, `Ya lo publican ${listNames(items[0].outlets.map((o) => o.name))}.`]
  }
  if (kind === 'cierre') {
    const many = items[0].outlets.length > 1 ? `Lo que más medios contaron hoy: ` : 'De hoy queda esto: '
    return [`${name}.`, `${many}${lines[0]}`, ...(lines[1] ? [`Para leer sin prisa: ${lines[1]}`] : [])]
  }
  return kind === 'matutina' || kind === 'seccion'
    ? [`${name}, ${longDate(day)}.`, lines.join('\n')]
    : [`${name}. ${COUNT[items.length] || items.length} temas${shown < items.length ? ', entre ellos' : ''}:`, lines.join('\n')]
}

// The fullest version that fits: first the sign-off goes, then the last lines.
export const socialText = ({ base, day, id, items, kind, limit, section, source }: {
  base: string; day: string; id: string; items: CorteItem[]; kind: Kind; limit: number; section?: string; source: 'threads' | 'x'
}) => {
  const url = corteUrl(base, id, kind, source)
  const name = corteName({ kind, section })
  const signOff = {
    alcance: '', cierre: 'Con eso puedes cerrar el día:', matutina: 'Quién lo publicó y dónde leerlo:',
    seccion: 'Toda la sección, con quién publicó cada historia:', sobremesa: 'Escoge uno y pasa la sal:',
  }[kind]
  const length = source === 'x' ? xLength : (text: string) => [...text].length
  for (let shown = items.length; shown >= 1; shown--) {
    for (const last of signOff ? [signOff, ''] : ['']) {
      const text = [...body(kind, day, items, shown, name), last ? `${last}\n${url}` : url].join('\n\n')
      if (length(text) <= limit) return text
    }
  }
  return `${name}.\n\n${url}`
}

const hashtag = (text: string) => `#${text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '')}`

export const instagramText = (items: CorteItem[], section?: string, kind: Kind = section ? 'seccion' : 'sobremesa', day = '') => {
  const list = items.map((item) => `${sentence(item.title)} (${listNames(item.outlets.map((o) => o.name))})`).join('\n\n')
  if (kind === 'alcance') {
    return [
      `Alcance. ${sentence(items[0].title)}`,
      `Ya lo publican ${listNames(items[0].outlets.map((o) => o.name))}.`,
      'Link en el perfil.',
      '#noticias #méxico #últimahora',
    ].join('\n\n')
  }
  if (kind === 'matutina' || kind === 'cierre') {
    return [`${NAMES[kind]}${day ? `, ${longDate(day)}` : ''}.`, list, 'Quién lo publicó y dónde leerlo: link en el perfil.', `#noticias #méxico ${hashtag(NAMES[kind])}`].join('\n\n')
  }
  return [
    section
      ? `Lo mejor de ${section} hoy: ${COUNT[items.length]?.toLowerCase() || items.length} historias y quién las publicó.`
      : `${COUNT[items.length] || items.length} temas para la mesa de hoy.`,
    list,
    section ? 'Desliza para verlas. Toda la sección, en el link del perfil.' : 'Link en el perfil.',
    section ? `#noticias #méxico ${hashtag(section)}` : '#noticias #méxico #sobremesa',
  ].join('\n\n')
}

// idAt: the slot's own time when it goes out at another (a late section post keeps its slot's id).
export const compose = ({ base, createdAt, idAt, items, kind, at, section, warnings = [], writtenBy }: {
  at: string; base: string; createdAt: number; idAt?: string; items: CorteItem[]; kind: Kind; section?: string
  warnings?: string[]; writtenBy: Corte['writtenBy']
}): Corte => {
  const day = at.slice(0, 10)
  const slotAt = idAt || at
  const id =
    kind === 'alcance' || kind === 'seccion' ? `${slotAt.slice(0, 10)}-${kind}-${slotAt.slice(11).replace(':', '')}` : `${slotAt.slice(0, 10)}-${kind}`
  const common = { base, day, id, items, kind, section }
  return {
    at, createdAt, deadline: createdAt + DECIDE_MS, id, items, kind, ...(section ? { section } : {}), status: 'draft',
    texts: {
      // Every corte has an Instagram text; whether it goes depends on its picture (instagramMedia).
      instagram: instagramText(items, section, kind, day),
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

// --- reels ------------------------------------------------------------------------------------------------------

// Which version of a corte a reel shows: a reel rendered before the owner edited a headline is stale.
export const reelHash = (corte: Pick<Corte, 'at' | 'items' | 'kind' | 'section'>) => {
  const text = JSON.stringify([corte.kind, corte.section || '', corte.at, corte.items.map((i) => [i.title, i.outlets.map((o) => o.name)])])
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0
  return hash.toString(36)
}
export const reelReady = (corte: Corte) => Boolean(corte.reel && corte.reel.hash === reelHash(corte))
export const reelUrl = (corte: Corte, base: string) => `${base}/cortes/${corte.id}/reel.mp4?v=${corte.reel?.hash || ''}`
// Matches the cover frame each template chooses (lib/reels/templates.tsx), close enough for every one.
const REEL_COVER_MS = 2600

// What Instagram gets: a ready reel; otherwise the carousel (sections) or the list card (sobremesa); otherwise
// nothing yet: the next feeder visit after the reel is rendered adds the Instagram post on its own.
export const instagramChannel = (corte: Corte, base: string) => {
  const text = corte.texts.instagram
  if (!text) return {}
  if (reelReady(corte)) return { instagram: { text, video: { cover_ms: REEL_COVER_MS, url: reelUrl(corte, base) } } }
  if (corte.kind === 'seccion' || corte.kind === 'sobremesa') return { instagram: { images: instagramImages(corte, base), text } }
  return {}
}

// A section goes to Instagram as a carousel (cover, one slide per story, the way to the rest); the sobremesa
// as its one list card.
export const carouselSlides = (corte: Corte) => corte.items.length + 2
export const instagramImages = (corte: Corte, base: string) =>
  corte.kind === 'seccion'
    ? Array.from({ length: carouselSlides(corte) }, (_, n) => ({
        alt: (n === 0
          ? `${corteName(corte)}: ${corte.items.length} historias`
          : n <= corte.items.length
            ? `${corte.items[n - 1].title}. Publicado por ${listNames(corte.items[n - 1].outlets.map((o) => o.name))}`
            : `Toda la sección ${corte.section} en panfleto.com.mx`
        ).slice(0, 900),
        url: `${base}/cortes/${corte.id}/carrusel/${n}.jpg`,
      }))
    : [{
        alt: `${corteName(corte)}: ${corte.items.map((item) => item.title).join('. ')}`.slice(0, 900),
        url: `${base}/cortes/${corte.id}/instagram.jpg`,
      }]
// Last guard before the networks: an Alcance whose story an earlier corte (not a blocked one) already told stays home.
const repeats = (corte: Corte, all: Corte[]) =>
  corte.kind === 'alcance' &&
  wasTold(
    toldBy(all.filter((c) => c.id !== corte.id && c.status !== 'rejected' && c.createdAt < corte.createdAt && corte.createdAt - c.createdAt < FEED_DAY_MS)),
    { title: corte.items[0].original || corte.items[0].title, url: corte.items[0].sourceUrl },
  )
// What feeder writes into the corte's Telegram message once Buffer publishes, its links following (feeder/__main__.py).
export const publishedMessage = (corte: Corte, base: string) =>
  [`📣 Panfleto · ${corteName(corte)} ya salió`, corte.items.map((item) => `• ${item.title}`).join('\n'), `En el sitio: ${base}/cortes/${corte.id}`]
    .join('\n\n')
    .slice(0, 3000)
export const feedPosts = (cortes: Corte[], base: string, now: number) =>
  cortes
    .filter((corte) => corte.status === 'approved' && now - corte.createdAt < FEED_DAY_MS)
    .filter((corte) => !repeats(corte, cortes))
    .map((corte) => ({
      at: corte.at,
      channels: {
        threads: { text: corte.texts.threads },
        twitter: { text: corte.texts.x },
        ...instagramChannel(corte, base),
      },
      // An hour after the decision closes it is old news, whatever was down.
      expires: stamp(corte.deadline + 60 * MINUTE),
      id: corte.id,
      // feeder writes the links into the corte's own Telegram message instead of sending a new one.
      ...(corte.telegram ? { notify: { message_id: corte.telegram.messageId, text: publishedMessage(corte, base) } } : {}),
    }))
