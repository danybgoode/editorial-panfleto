import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React, { cache } from 'react'

import { sectionLabel } from '@/lib/taxonomy'
import { ReadSignal } from '@/components/Edition/ReadSignal'
import { loadReaderArticle, ReaderArticle } from '@/components/Edition/ReaderArticle'
import { getHouseKey, loadCachedHouseEdition } from '@/lib/house/edition'
import { MinifluxRequestError } from '@/lib/miniflux/client'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

// The public reader view of a house-edition story: the full imported text, cleaned, with the paywall rail and
// the discussion. Read with the house key, so only entries from the redacción's sources resolve. Cached for
// an hour per story.
export const revalidate = 3600
export const maxDuration = 90
// Rendered per request, as before 6 Dec 2026: the story comes from Miniflux and the publisher's page with no-store
// fetches, which fail a static render (made static that day, every story answered 500). Caching these pages needs
// those fetches cached first.

type PageProps = { params: Promise<{ id: string }> }

// Once per request, shared by the page and its metadata.
const loadStory = cache((key: string, entryId: number) =>
  loadReaderArticle(key, entryId, () => loadCachedHouseEdition()),
)

export default async function HouseArticlePage({ params }: PageProps) {
  const { id: rawId } = await params
  const entryId = Number(rawId)
  const key = getHouseKey()
  if (!key || !Number.isInteger(entryId) || entryId <= 0) notFound()

  let data: Awaited<ReturnType<typeof loadReaderArticle>>
  try {
    data = await loadStory(key, entryId)
  } catch (error) {
    if (error instanceof MinifluxRequestError && (error.status === 404 || error.status === 400)) notFound()
    console.error(`[edicion] failed to load article ${entryId}:`, error)
    throw error
  }

  return (
    <ReaderArticle
      back={{ href: '/', label: 'la portada' }}
      base="/edicion"
      data={data}
      entryId={entryId}
      invite={
        <aside className="edition-invite">
          <ReadSignal section={sectionLabel(data.article.categoryTitle)} />
          <p>
            Leíste esto en la <strong>Edición Panfleto</strong>, armada con las fuentes que verifica la
            redacción. <Link href="/unete" prefetch={false}>Crea tu cuenta</Link> y tu portada se arma con
            los medios que tú sigues.
          </p>
        </aside>
      }
    />
  )
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  // The text belongs to its publisher: readable here, but the original is the page search engines should list.
  const robots = { follow: true, index: false }
  const entryId = Number((await params).id)
  const key = getHouseKey()
  if (!key || !Number.isInteger(entryId) || entryId <= 0) return { robots }

  try {
    const { article } = await loadStory(key, entryId)
    const description = `De ${article.feedTitle || 'la fuente original'}, en la Edición Panfleto.`
    // The card itself is opengraph-image.tsx, beside this file. Not mergeOpenGraph's default image, which would win.
    const { images: _default, ...openGraph } = mergeOpenGraph({ description, title: article.title }) ?? {}
    return {
      description,
      openGraph,
      robots,
      title: `${article.title} · Panfleto`,
      twitter: { card: 'summary_large_image', description, title: article.title },
    }
  } catch {
    return { robots }
  }
}
