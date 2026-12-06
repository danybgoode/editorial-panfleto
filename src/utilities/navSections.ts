import { cache } from 'react'
import { getPayload } from 'payload'

import configPromise from '@payload-config'
import type { Section } from '@/payload-types'
import { loadCachedHouseEdition } from '@/lib/house/edition'
import { sectionsFromEditionCategories } from './editionSections'

export { sectionsFromEditionCategories }

export const filterCmsNavSections = (sections: Section[]): Section[] =>
  sections.filter(
    (section) =>
      section.slug?.toLowerCase() !== 'pruebas' && section.name?.toLowerCase() !== 'pruebas',
  )

// The sections the site navigates by, in the shared header and footer: the house edition's (what the public Portada
// shows). The CMS sections are only the fallback when no edition can be read: they have no articles of their own
// today, so listing them beside the edition's would send readers to empty pages.
//
// No cookies here (6 Dec 2026): the header and footer are on every page, and reading the session made every public
// page dynamic, so each visit rendered from scratch. A signed-in reader's own sections replace these in the browser
// (Header/Component.client.tsx asks /tu-edicion/secciones).
export const resolveNavSections = cache(async (): Promise<Section[]> => {
  try {
    const house = await loadCachedHouseEdition()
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
