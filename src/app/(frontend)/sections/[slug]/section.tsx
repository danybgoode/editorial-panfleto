import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { after } from 'next/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { ArticleCard } from '@/components/Editorial/ArticleCard'
import { InfiniteArticleList } from '@/components/Editorial/InfiniteArticleList'
import { SectionHeading } from '@/components/Editorial/SectionHeading'
import { SectionFront } from '@/components/Edition/SectionFront'
import { loadCachedHouseEdition } from '@/lib/house/edition'
import type { Edition } from '@/lib/personalized/ranking'
import { loadReads } from '@/lib/reads'
import { sectionHref, sectionSlug } from '@/lib/taxonomy'
import { loadPersonalizedEdition } from '@/lib/personalized/load'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'
import type { Article } from '@/payload-types'
import { getSectionHref, siteName } from '@/utilities/editorial'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

const INITIAL_LIMIT = 12

// One section page, two routes: /sections/[slug] (the house edition's, static and shared by every signed-out visitor)
// and /tu-edicion/seccion/[slug] (a signed-in reader's own, dynamic; the proxy rewrites /sections/* there for them).
// 6 Dec 2026: one page that read the session cookie made every section page dynamic for everybody.
type Options = { personal: boolean }

const articleSelect = {
  articleType: true,
  author: true,
  coAuthors: true,
  featuredImage: true,
  headline: true,
  populatedAuthors: true,
  publishedAt: true,
  section: true,
  slug: true,
  summary: true,
} as const

// A section of today's edition: the reader's own when signed in and they have it, otherwise the house
// edition's (what every signed-out visitor's Portada shows). Null when neither has the section.
async function findEditionSection(slug: string, { personal, refresh = true }: Options & { refresh?: boolean }) {
  const now = Date.now()
  const cookieValue = personal ? (await cookies()).get(SESSION_COOKIE)?.value : undefined
  const match = (edition?: Edition | null) =>
    edition?.sections.find((section) => sectionSlug(section.category) === slug && section.stories.length > 0)

  if (personal && resolvePersonalizedReader(cookieValue)) {
    try {
      const loaded = await loadPersonalizedEdition(cookieValue, { now })
      if (refresh && loaded?.refresh) after(loaded.refresh)
      const own = match(loaded?.edition)
      if (own && loaded) return { base: '/tu-edicion' as const, category: own.category, edition: loaded.edition, now }
    } catch (error) {
      console.error('[sections] personalized edition failed', { message: String(error) })
    }
  }
  try {
    const house = await loadCachedHouseEdition()
    const own = match(house?.edition)
    if (own && house) return { base: '/edicion' as const, category: own.category, edition: house.edition, now }
  } catch (error) {
    console.error('[sections] house edition failed', { message: String(error) })
  }
  return null
}

export async function SectionPage({ personal, slug }: Options & { slug: string }) {
  const decodedSlug = decodeURIComponent(slug).toLowerCase()

  if (decodedSlug === 'pruebas') {
    notFound()
  }

  const found = await findEditionSection(decodedSlug, { personal })
  if (found) {
    const reads = await loadReads(found.now)
    return <SectionFront base={found.base} category={found.category} edition={found.edition} now={found.now} reads={reads} />
  }

  const payload = await getPayload({ config: configPromise })
  const sectionResult = await payload.find({
    collection: 'sections',
    depth: 0,
    limit: 1,
    overrideAccess: false,
    pagination: false,
    where: {
      slug: {
        equals: decodeURIComponent(slug),
      },
    },
  })
  const section = sectionResult.docs[0]

  if (!section || section.isActive === false) notFound()

  const [articles, latest] = await Promise.all([
    payload.find({
      collection: 'articles',
      depth: 2,
      limit: INITIAL_LIMIT + 1,
      overrideAccess: false,
      pagination: false,
      select: articleSelect,
      sort: '-publishedAt',
      where: {
        section: {
          equals: section.id,
        },
      },
    }),
    payload.find({
      collection: 'articles',
      depth: 2,
      limit: 6,
      overrideAccess: false,
      pagination: false,
      select: articleSelect,
      sort: '-publishedAt',
    }),
  ])

  const hasMore = articles.docs.length > INITIAL_LIMIT
  const allDocs = (hasMore ? articles.docs.slice(0, INITIAL_LIMIT) : articles.docs) as Article[]
  const [lead, ...rest] = allDocs
  const middleStories = rest.slice(0, 3)
  const riverStories = rest.slice(3)
  const latestStories = (latest.docs as Article[]).filter((article) => article.id !== lead?.id)

  const lastArticle = allDocs[allDocs.length - 1]
  const initialCursor = hasMore && lastArticle?.publishedAt ? lastArticle.publishedAt : null

  return (
    <div className="section-page ep-container">
      <header className="archive-header section-page__header">
        <SectionHeading eyebrow="Sección">{section.name}</SectionHeading>
        {section.description && <p>{section.description}</p>}
      </header>

      {lead ? (
        <>
          <section aria-label="Portada de sección" className="section-front">
            <ArticleCard article={lead} imageSize="medium" priority showSummary variant="lead" />
            <div className="section-front__stack">
              {middleStories.map((article) => (
                <ArticleCard
                  article={article}
                  key={article.id}
                  showImage={false}
                  showSummary
                />
              ))}
            </div>
            <aside aria-label="Últimas noticias" className="news-rail">
              <h2>Últimas noticias</h2>
              <div>
                {latestStories.slice(0, 5).map((article) => (
                  <ArticleCard
                    article={article}
                    imageSize="thumbnail"
                    key={article.id}
                    showSummary={false}
                  />
                ))}
              </div>
            </aside>
          </section>

          {/* SSR river articles */}
          {riverStories.length > 0 && (
            <div className="archive-list section-river">
              {riverStories.map((article) => (
                <ArticleCard article={article} key={article.id} variant="stream" />
              ))}
            </div>
          )}

          {/* Infinite scroll — older articles */}
          {hasMore && (
            <InfiniteArticleList
              initialArticles={[]}
              initialCursor={initialCursor}
              sectionSlug={section.slug ?? ''}
              limit={INITIAL_LIMIT}
            />
          )}
        </>
      ) : (
        <div className="empty-state">
          <h1>{section.name}</h1>
          <p>No hay artículos publicados en esta sección todavía.</p>
        </div>
      )}
    </div>
  )
}

export async function sectionMetadata({ personal, slug }: Options & { slug: string }): Promise<Metadata> {
  const decodedSlug = decodeURIComponent(slug).toLowerCase()

  if (decodedSlug === 'pruebas') {
    return { title: `No encontrado | ${siteName}` }
  }

  const found = await findEditionSection(decodedSlug, { personal, refresh: false })
  if (found) {
    const title = `${found.category} | ${siteName}`
    const description = `Lo de hoy en ${found.category}: las historias de las últimas 24 horas, con quién las publicó.`
    return found.base === '/tu-edicion'
      ? { robots: { follow: false, index: false }, title: `${found.category} · Tu edición | ${siteName}` }
      : {
          alternates: { canonical: sectionHref(found.category) },
          description,
          openGraph: { description, title },
          title,
        }
  }

  const payload = await getPayload({ config: configPromise })
  const result = await payload.find({
    collection: 'sections',
    depth: 0,
    limit: 1,
    overrideAccess: false,
    pagination: false,
    where: {
      slug: {
        equals: decodeURIComponent(slug),
      },
    },
  })
  const section = result.docs[0]

  return {
    alternates: {
      canonical: section ? getSectionHref(section) : '/',
    },
    description: section?.description || `Artículos de ${section?.name || 'sección'} en ${siteName}.`,
    openGraph: {
      description: section?.description || `Artículos de ${section?.name || 'sección'} en ${siteName}.`,
      title: section ? `${section.name} | ${siteName}` : siteName,
      url: section ? getSectionHref(section) : '/',
    },
    title: section ? `${section.name} | ${siteName}` : siteName,
  }
}
