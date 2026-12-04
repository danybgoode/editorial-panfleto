import { cache } from 'react'
import { cookies } from 'next/headers'
import { getPayload } from 'payload'

import configPromise from '@payload-config'
import type { Section } from '@/payload-types'
import { loadPersonalizedEdition } from '@/lib/personalized/load'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'
import { loadHouseEdition } from '@/lib/house/edition'
import { sectionLabel, sectionSlug } from '@/lib/taxonomy'

export const filterCmsNavSections = (sections: Section[]): Section[] =>
  sections.filter(
    (section) =>
      section.slug?.toLowerCase() !== 'pruebas' && section.name?.toLowerCase() !== 'pruebas',
  )

export const sectionsFromEditionCategories = (categories: string[]): Section[] =>
  categories.map(
    (category, index) =>
      ({
        createdAt: new Date().toISOString(),
        id: index + 1,
        isActive: true,
        name: sectionLabel(category),
        slug: sectionSlug(category),
        updatedAt: new Date().toISOString(),
      }) as unknown as Section,
  )

// The sections the site navigates by: the reader's own edition's when signed in, otherwise the house edition's
// (what the public Portada shows). The CMS sections are only the fallback when no edition can be read: they
// have no articles of their own today, so listing them beside the edition's would send readers to empty pages.
export const resolveNavSections = cache(async (): Promise<Section[]> => {
  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value
  if (resolvePersonalizedReader(cookieValue)) {
    try {
      const loaded = await loadPersonalizedEdition(cookieValue)
      if (loaded?.edition?.sections?.length) {
        return sectionsFromEditionCategories(loaded.edition.sections.map((section) => section.category))
      }
    } catch {
      // Fall through to the house edition.
    }
  }
  try {
    const house = await loadHouseEdition()
    if (house?.edition?.sections?.length) {
      return sectionsFromEditionCategories(house.edition.sections.map((section) => section.category))
    }
  } catch {
    // Fall through to the CMS sections.
  }

  const payload = await getPayload({ config: configPromise })
  const sections = await payload.find({
    collection: 'sections',
    depth: 0,
    limit: 8,
    overrideAccess: false,
    pagination: false,
    sort: 'displayOrder',
    where: {
      isActive: {
        equals: true,
      },
    },
  })
  return filterCmsNavSections(sections.docs)
})
