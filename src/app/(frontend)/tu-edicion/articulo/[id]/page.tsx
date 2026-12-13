import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { loadReaderArticle, ReaderArticle } from '@/components/Edition/ReaderArticle'
import { MinifluxRequestError } from '@/lib/miniflux/client'
import { loadPersonalizedEdition } from '@/lib/personalized/load'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 90

type PageProps = {
  params: Promise<{
    id: string
  }>
}

export default async function PersonalizedArticlePage({ params }: PageProps) {
  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value
  const reader = resolvePersonalizedReader(cookieValue)
  if (!reader) redirect('/tu-edicion/conectar')

  const { id: rawId } = await params
  const entryId = Number(rawId)
  if (!Number.isFinite(entryId) || entryId <= 0) notFound()

  let data: Awaited<ReturnType<typeof loadReaderArticle>>
  try {
    data = await loadReaderArticle(reader.key, entryId, (now) => loadPersonalizedEdition(cookieValue, { now }))
  } catch (error) {
    if (error instanceof MinifluxRequestError) {
      if (error.status === 401) redirect('/tu-edicion/salir')
      if (error.status === 404) notFound()
    }
    console.error(`[tu-edicion] failed to load article ${entryId}:`, error)
    throw error
  }

  return (
    <ReaderArticle
      back={{ href: '/tu-edicion', label: 'Tu edición' }}
      base="/tu-edicion"
      data={data}
      entryId={entryId}
    />
  )
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id: rawId } = await params
  return {
    robots: { follow: false, index: false },
    title: `Artículo ${rawId} · Tu edición`,
  }
}
