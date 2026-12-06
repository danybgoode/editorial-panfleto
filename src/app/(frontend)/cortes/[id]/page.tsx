import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React, { cache } from 'react'

import { CorteStories } from '@/components/Cortes/CorteStories'
import { headline, summary } from '@/lib/cortes/page'
import { longDate, corteName } from '@/lib/cortes/plan'
import { corteStore } from '@/lib/cortes/store'
import { getServerSideURL } from '@/utilities/getURL'

// Approved cortes only, so the page can be shared by everyone for a couple of minutes (6 Dec 2026: rendered per visit
// before). A corte asked for while still a draft is a 404 for at most that long once approved; its posts go out later.
export const revalidate = 120
// None built ahead: each page is rendered on its first visit, then served from the cache until it revalidates. Without
// this, a dynamic segment renders on every request whatever `revalidate` says.
export const generateStaticParams = async () => []

type PageProps = { params: Promise<{ id: string }> }

const load = cache(async (id: string) => {
  const corte = await corteStore().get(id)
  return corte?.status === 'approved' ? corte : null
})

export default async function CortePage({ params }: PageProps) {
  const corte = await load((await params).id)
  if (!corte) notFound()
  const base = getServerSideURL()
  const published = new Date(corte.decidedAt || corte.createdAt).toISOString()
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    articleBody: summary(corte),
    author: { '@id': `${base}/#organization`, '@type': 'NewsMediaOrganization', name: 'Panfleto', url: base },
    citation: corte.items.map((item) => ({ '@type': 'CreativeWork', publisher: item.sourceName, url: item.sourceUrl })),
    dateModified: published,
    datePublished: published,
    headline: headline(corte).slice(0, 110),
    image: `${base}/cortes/${corte.id}/instagram.jpg`,
    inLanguage: 'es-MX',
    mainEntityOfPage: `${base}/cortes/${corte.id}`,
    publisher: { '@id': `${base}/#organization`, '@type': 'NewsMediaOrganization', logo: `${base}/icon-512.png`, name: 'Panfleto' },
  }

  return (
    <article className="ep-container corte">
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        type="application/ld+json"
      />
      <header className="front-context">
        <p>
          {longDate(corte.at.slice(0, 10))}, {corte.at.slice(11)}
        </p>
        <h1>{corteName(corte)}</h1>
        {corte.kind === 'alcance' && <p>Alcance le decían en la prensa a la noticia que llegaba con la edición cerrada.</p>}
      </header>
      <CorteStories corte={corte} />
      <p className="corte__more">
        <Link href="/">La portada de hoy</Link>
        <Link href="/cortes" prefetch={false}>
          Todos los cortes
        </Link>
      </p>
    </article>
  )
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const corte = await load((await params).id)
  if (!corte) return { robots: { index: false } }
  const title = headline(corte)
  const description = summary(corte).slice(0, 300)
  return {
    alternates: { canonical: `/cortes/${corte.id}` },
    description,
    openGraph: { description, title, type: 'article', url: `/cortes/${corte.id}` },
    title: `${title} · Panfleto`,
    twitter: { card: 'summary_large_image', description, title },
  }
}
