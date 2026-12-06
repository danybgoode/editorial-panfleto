import type { Metadata } from 'next'
import { getPayload } from 'payload'

import configPromise from '@payload-config'

import { SectionPage, sectionMetadata } from './section'

// The house edition's section, the same for every signed-out visitor: static, regenerated every ten minutes.
// A signed-in reader never gets this page: the proxy sends /sections/* to /tu-edicion/seccion/* for them.
export const revalidate = 600

type Args = { params: Promise<{ slug?: string }> }

export async function generateStaticParams() {
  const payload = await getPayload({ config: configPromise })
  const sections = await payload.find({
    collection: 'sections',
    depth: 0,
    limit: 100,
    overrideAccess: false,
    pagination: false,
    select: {
      slug: true,
    },
    where: {
      isActive: {
        equals: true,
      },
    },
  })

  return sections.docs.filter((s) => s.slug?.toLowerCase() !== 'pruebas').map(({ slug }) => ({ slug }))
}

export default async function Page({ params }: Args) {
  return <SectionPage personal={false} slug={(await params).slug ?? ''} />
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  return sectionMetadata({ personal: false, slug: (await params).slug ?? '' })
}
