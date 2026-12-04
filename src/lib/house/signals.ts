import { sameSection } from '@/lib/taxonomy'

// What a visitor reads before they have an account, kept only in their own browser (localStorage): a count of
// stories opened per section of the house edition. Nothing about which story, nothing sent anywhere. The
// sign-up picker reads it to pre-check the sections they actually read ("leíste 5").

export const SIGNALS_KEY = 'panfleto_leido'
const MAX_SECTIONS = 40

export type ReadingSignals = Record<string, number>

export const parseSignals = (raw: string | null): ReadingSignals => {
  if (!raw) return {}
  try {
    const value = JSON.parse(raw) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const out: ReadingSignals = {}
    for (const [key, count] of Object.entries(value)) {
      if (typeof count === 'number' && Number.isFinite(count) && count > 0 && key.length <= 80) out[key] = count
    }
    return out
  } catch {
    return {}
  }
}

export const recordSignal = (signals: ReadingSignals, section: string): ReadingSignals => {
  const name = section.trim().slice(0, 80)
  if (!name) return signals
  const next = { ...signals, [name]: (signals[name] || 0) + 1 }
  const entries = Object.entries(next)
  // Bounded: keep the most-read sections if somebody reads across very many.
  return entries.length > MAX_SECTIONS
    ? Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_SECTIONS))
    : next
}

// The picker's default: the sections they read, or every section when there's nothing to go on yet.
// Counts recorded under an older name ("Tech") still count for its section ("Tecnología").
export const preselectedSections = (sections: string[], signals: ReadingSignals): Set<string> => {
  const read = sections.filter((section) =>
    Object.entries(signals).some(([name, count]) => count > 0 && sameSection(name, section)),
  )
  return new Set(read.length > 0 ? read : sections)
}
