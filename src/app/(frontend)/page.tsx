import type { Metadata } from 'next'
import Link from 'next/link'
import { after } from 'next/server'
import React from 'react'

import { EditionFront } from '@/components/Edition/EditionFront'
import { SOCIAL } from '@/Header/Nav/links'
import { ArticleCard } from '@/components/Editorial/ArticleCard'
import { formatAge } from '@/components/Editorial/StoryCard'
import { corteName } from '@/lib/cortes/plan'
import { publishedCortes } from '@/lib/cortes/store'
import { loadHouseEdition } from '@/lib/house/edition'
import { loadReads, mostRead } from '@/lib/reads'
import type { EditionResult } from '@/lib/personalized/edition'
import type { Article } from '@/payload-types'
import { formatEditorialDate } from '@/utilities/editorial'
import { getServerSideURL } from '@/utilities/getURL'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

// The public Portada (Panfleto consolidation P4): the house edition, built from the redacción's validated
// sources with the same engine as a reader's own edition, under whatever the newsroom has published.
// A signed-in reader asking for `/` is rewritten to their own edition by the proxy; this page is the one
// every signed-out visitor shares, regenerated every five minutes.
export const revalidate = 300

const NEWSROOM_STORIES = 4

async function loadNewsroom(): Promise<Article[]> {
  try {
    const payload = await getPayload({ config: configPromise })
    const { docs } = await payload.find({
      collection: 'articles',
      depth: 2,
      limit: NEWSROOM_STORIES,
      overrideAccess: false,
      pagination: false,
      sort: '-publishedAt',
    })
    return docs as Article[]
  } catch (error) {
    console.error('[portada] newsroom articles failed', { message: String(error) })
    return []
  }
}

async function loadHouse(now: number): Promise<EditionResult | null> {
  try {
    const loaded = await loadHouseEdition(now)
    if (loaded?.refresh) after(loaded.refresh)
    return loaded
  } catch (error) {
    console.error('[portada] house edition failed', { message: String(error) })
    return null
  }
}

// Loading lives outside the component: it reads the clock and may schedule the stale edition's refresh.
async function loadPage() {
  const now = Date.now()
  const [newsroom, house, [corte], reads] = await Promise.all([loadNewsroom(), loadHouse(now), publishedCortes(1), loadReads(now)])
  // Yesterday's is in the archive, not on today's front page.
  return { corte: corte && now - corte.createdAt < 14 * 3_600_000 ? corte : null, house, newsroom, now, reads }
}

// Who publishes this, in the form search engines and assistants read.
const publisherJsonLd = () => {
  const url = getServerSideURL()
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@id': `${url}/#organization`,
        '@type': 'NewsMediaOrganization',
        logo: `${url}/icon-512.png`,
        name: 'Panfleto',
        sameAs: SOCIAL.map((account) => account.href),
        url,
      },
      {
        '@id': `${url}/#website`,
        '@type': 'WebSite',
        description,
        inLanguage: 'es-MX',
        name: 'Panfleto',
        publisher: { '@id': `${url}/#organization` },
        url,
      },
    ],
  }
}

export default async function HomePage() {
  const { corte, house, newsroom, now, reads } = await loadPage()
  const edition = house?.edition

  return (
    <div className="newspaper-home">
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(publisherJsonLd()) }}
        type="application/ld+json"
      />
      <section className="front-context ep-container" aria-label="Edición Panfleto">
        <p>{formatEditorialDate(new Date(now).toISOString(), { weekday: 'long' })}</p>
        <h1>Edición Panfleto</h1>
        <p>
          {edition
            ? `${edition.storyCount} historias de las últimas 24 horas, de las fuentes que verifica la redacción; arriba, las que publicaron varios medios. Actualizada ${formatAge(new Date(house.builtAt).toISOString(), now)}. `
            : 'Noticias, cultura e ideas con criterio editorial. '}
          <Link href="/unete" prefetch={false}>
            Arma la tuya con tus fuentes →
          </Link>
        </p>
      </section>

      {corte && (
        <p className="corte-strip ep-container">
          <strong>{corteName(corte)}</strong>
          <Link href={`/cortes/${corte.id}`} prefetch={false}>
            {corte.items[0].title}
            {corte.items.length > 1 ? ` y ${corte.items.length - 1} más` : ''} →
          </Link>
        </p>
      )}

      {newsroom.length > 0 && (
        <section aria-label="De la redacción" className="edition-row ep-container">
          {newsroom.map((article) => (
            <ArticleCard article={article} key={article.id} showSummary={false} />
          ))}
        </section>
      )}

      {edition && edition.front.length > 0 ? (
        <EditionFront base="/edicion" edition={edition} now={now} read={mostRead(edition, reads)} />
      ) : (
        newsroom.length === 0 && (
          <section className="empty-state ep-container">
            <p>La edición se está armando. Vuelve en unos minutos, o mira todo en orden en el{' '}
              <Link href="/lector">Lector</Link>.
            </p>
          </section>
        )
      )}
    </div>
  )
}

const description = 'Las noticias del día, ordenadas por cuántos medios las cubren. Sin algoritmo, sin anuncios.'
const title = 'Panfleto · Las noticias de hoy en México y el mundo'

export const generateMetadata = (): Metadata => ({
  alternates: { canonical: '/' },
  description,
  openGraph: mergeOpenGraph({ description, title, url: '/' }),
  title,
})
