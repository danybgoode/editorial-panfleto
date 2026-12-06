import type { Metadata } from 'next'

import { SectionPage, sectionMetadata } from '../../../sections/[slug]/section'

// A signed-in reader's /sections/<slug> (the proxy rewrites it here): their own edition's section when they have it,
// the house edition's otherwise. Per reader, so never cached.
export const dynamic = 'force-dynamic'

type Args = { params: Promise<{ slug?: string }> }

export default async function Page({ params }: Args) {
  return <SectionPage personal slug={(await params).slug ?? ''} />
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  return sectionMetadata({ personal: true, slug: (await params).slug ?? '' })
}
