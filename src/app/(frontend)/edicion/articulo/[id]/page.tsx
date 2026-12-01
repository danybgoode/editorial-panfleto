import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { ReadSignal } from '@/components/Edition/ReadSignal'
import { loadReaderArticle, ReaderArticle } from '@/components/Edition/ReaderArticle'
import { getHouseKey, loadHouseEdition } from '@/lib/house/edition'
import { MinifluxRequestError } from '@/lib/miniflux/client'

// The public reader view of a house-edition story: the full imported text, cleaned, with the paywall rail and
// the discussion. Read with the house key, so only entries from the redacción's sources resolve. Cached for
// an hour per story.
export const revalidate = 3600

type PageProps = { params: Promise<{ id: string }> }

export default async function HouseArticlePage({ params }: PageProps) {
  const { id: rawId } = await params
  const entryId = Number(rawId)
  const key = getHouseKey()
  if (!key || !Number.isInteger(entryId) || entryId <= 0) notFound()

  let data: Awaited<ReturnType<typeof loadReaderArticle>>
  try {
    data = await loadReaderArticle(key, entryId, (now) => loadHouseEdition(now))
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
          <ReadSignal section={data.article.categoryTitle} />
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

export async function generateMetadata(): Promise<Metadata> {
  // The text belongs to its publisher: readable here, but the original is the page search engines should list.
  return { robots: { follow: true, index: false } }
}
