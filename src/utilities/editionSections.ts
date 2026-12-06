import type { Section } from '@/payload-types'
import { sectionLabel, sectionSlug } from '@/lib/taxonomy'

// An edition's categories as the nav's sections. Pure, so the header can use it in the browser too.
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
