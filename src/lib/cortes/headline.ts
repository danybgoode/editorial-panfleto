// The deterministic headline engine: a published headline, made fit to post, with nothing invented. It never
// translates and never adds a fact; it removes what a feed leaves on a headline (the site's name, "LIVE:", an
// episode number), normalises typography, and shortens at a clause boundary when it must. Spanish and English alike.
//
// It also says what isn't news (a newsletter roundup, a recipe, a sponsored post), so the choosing can skip it.
// Pure: the specs cover it, and the writers (write.ts) can lean on it.

// A pipe almost always introduces the site's name; a dash only when what follows is a domain (a dash inside a
// headline, "Biden - Trump", is the headline's).
const SITE_SUFFIX = /\s+(?:\|\s+[^|]{2,40}|[–—-]\s+[a-z0-9-]+\.(?:com|mx|org|net|es|news)(?:\.mx)?)\s*$/i
const PREFIXES = /^(?:live|en vivo|última hora|breaking|exclusive|exclusiva|opinion|opinión|analysis|análisis|video|watch|podcast|newsletter)\s*[:|–—-]\s*/i
const EPISODE = /^(?:#?\d{1,4}[.:)]\s+|ep(?:isode|isodio)?\.?\s*\d+\s*[:.–-]\s*)/i
const NOT_NEWS = [
  /\b(?:daily|weekly|newsletter|roundup|digest|resumen semanal|boletín)\b.*:\s/i,
  /^\d{1,2}\s*(?:mejores|best|things|cosas|razones|reasons)\b/i,
  /\b(?:receta|recipe|horóscopo|horoscope|sponsored|patrocinado|oferta|deal of the day|black friday deal|cupón)\b/i,
  /\b(?:el secreto para|how to make|cómo preparar)\b/i,
]

export const MAX_HEADLINE = 110

const typography = (text: string) =>
  text
    .replace(/&(?:amp|#38);/g, '&')
    .replace(/&(?:quot|#34);/g, '"')
    .replace(/&(?:#39|#x27|apos);/g, '’')
    .replace(/[   ]/g, ' ')
    .replace(/‑/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim()

// Shorter at the last clause boundary that keeps most of it, never mid-word, never with a dangling article.
export const shorten = (text: string, max = MAX_HEADLINE) => {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const clause = Math.max(cut.lastIndexOf(': '), cut.lastIndexOf('; '), cut.lastIndexOf(' — '), cut.lastIndexOf(', '))
  if (clause >= max * 0.55) return cut.slice(0, clause).trim()
  const word = cut.slice(0, cut.lastIndexOf(' ')).replace(/\s+(?:el|la|los|las|de|del|y|en|a|the|of|and|to|in|a|an)$/i, '')
  return `${word.trim()}…`
}

export const cleanHeadline = (raw: string, outlet = '') => {
  let text = typography(raw)
  if (outlet) {
    const escaped = outlet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    text = text.replace(new RegExp(`\\s+[|–—-]\\s+${escaped}\\s*$`, 'i'), '')
  }
  text = text.replace(SITE_SUFFIX, (match) => (match.trim().split(/\s+/).length <= 6 ? '' : match))
  text = text.replace(PREFIXES, '').replace(EPISODE, '')
  text = text.replace(/(?<!\.\.)[.。]+$/, '')
  return shorten(text.trim())
}

export const isNews = (title: string) => !NOT_NEWS.some((pattern) => pattern.test(title))
