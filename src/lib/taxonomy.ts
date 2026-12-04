// One taxonomy for the whole site. Stories arrive grouped by the category their Miniflux feed sits in, and those
// were named in English ("News", "Tech"), while the newspaper speaks Spanish and its CMS sections already had
// Spanish slugs. Every place that shows, links or counts a section reads it through here, so "Tech" and
// "Tecnología" are one section with one address: /sections/tecnologia.
//
// Pure and import-free (beyond slugify's logic, inlined), so the ranking specs and the edge of the app can load it.

export type SectionDef = { aliases: string[]; label: string; slug: string }

const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Order is the fallback order when two sections tie on volume. Aliases are compared as slugs.
export const SECTIONS: SectionDef[] = [
  { aliases: ['news', 'world', 'mundo', 'top-stories'], label: 'Noticias', slug: 'noticias' },
  { aliases: ['politics', 'politica'], label: 'Política', slug: 'politica' },
  { aliases: ['business'], label: 'Negocios', slug: 'negocios' },
  { aliases: ['economy', 'economics'], label: 'Economía', slug: 'economia' },
  { aliases: ['finance', 'markets'], label: 'Finanzas', slug: 'finanzas' },
  { aliases: ['tech', 'technology'], label: 'Tecnología', slug: 'tecnologia' },
  { aliases: ['science'], label: 'Ciencia', slug: 'ciencia' },
  { aliases: ['culture', 'arts'], label: 'Cultura', slug: 'cultura' },
  { aliases: ['sports', 'sport'], label: 'Deportes', slug: 'deportes' },
  { aliases: ['travel'], label: 'Viajes', slug: 'viajes' },
  { aliases: ['comics', 'comic'], label: 'Cómics', slug: 'comics' },
  { aliases: ['podcasts', 'podcast'], label: 'Pódcasts', slug: 'podcasts' },
  { aliases: ['reddit', 'forums', 'forum'], label: 'Foros', slug: 'foros' },
  { aliases: ['other', 'otros', 'all', 'uncategorized'], label: 'Otros', slug: 'otros' },
]

const BY_KEY = new Map<string, SectionDef>()
for (const def of SECTIONS) {
  BY_KEY.set(def.slug, def)
  BY_KEY.set(slugOf(def.label), def)
  for (const alias of def.aliases) BY_KEY.set(slugOf(alias), def)
}

// Any category name or slug, in either language, to its section. An unknown category keeps its own name.
export const sectionOf = (category: string): SectionDef => {
  const name = category.trim()
  const known = BY_KEY.get(slugOf(name))
  return known || { aliases: [], label: name || 'Otros', slug: slugOf(name) || 'otros' }
}

export const sectionLabel = (category: string) => sectionOf(category).label
export const sectionSlug = (category: string) => sectionOf(category).slug
export const sectionHref = (category: string) => `/sections/${sectionSlug(category)}`
export const sameSection = (a: string, b: string) => sectionSlug(a) === sectionSlug(b)

// Old English addresses to their Spanish section, for redirects.ts. Only aliases that differ from the slug.
export const sectionAliasRedirects = (): Array<{ from: string; to: string }> =>
  SECTIONS.flatMap((def) =>
    def.aliases
      .map(slugOf)
      .filter((alias) => alias !== def.slug)
      .map((alias) => ({ from: alias, to: def.slug })),
  )

type Categorized = { category: string }
type SectionLike<S extends Categorized> = { category: string; stories: S[] }

// An edition stored before this file existed carries English categories; this relabels it and merges sections
// that turn out to be one ("Culture" + "Cultura"), keeping the busiest first. Idempotent.
export const localizeEdition = <
  S extends Categorized,
  E extends { corroborated?: S[]; discussed?: S[]; front: S[]; sections: Array<SectionLike<S>> },
>(
  edition: E,
): E => {
  const relabel = (story: S): S => {
    const label = sectionLabel(story.category)
    return label === story.category ? story : { ...story, category: label }
  }
  const merged = new Map<string, SectionLike<S>>()
  for (const section of edition.sections) {
    const label = sectionLabel(section.category)
    const into = merged.get(label)
    if (into) into.stories.push(...section.stories.map(relabel))
    else merged.set(label, { category: label, stories: section.stories.map(relabel) })
  }
  return {
    ...edition,
    corroborated: edition.corroborated?.map(relabel),
    discussed: edition.discussed?.map(relabel),
    front: edition.front.map(relabel),
    // Only a merge changes the order; otherwise the ranking's order (busiest category first) stands.
    sections:
      merged.size === edition.sections.length
        ? [...merged.values()]
        : [...merged.values()].sort((a, b) => b.stories.length - a.stories.length),
  }
}
