import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import React from 'react'

import { EditionFront } from '@/components/Edition/EditionFront'
import { HouseBand } from '@/components/Edition/HouseBand'
import { SuggestionBand } from '@/components/Edition/SuggestionBand'
import { EarlierDays } from '@/components/Editorial/EntryList'
import { RefreshEditionButton } from '@/components/Editorial/RefreshEditionButton'
import { formatAge } from '@/components/Editorial/StoryCard'
import { DAY_MS, ReaderTokenRejected, ReaderUnavailable } from '@/lib/personalized/edition'
import { loadHouseCatalog, type CatalogCategory } from '@/lib/house/catalog'
import { catalogOverlap, houseBandStories, parseHouseLayer } from '@/lib/house/layer'
import { MinifluxRequestError, minifluxFetchAs, type MinifluxFeed } from '@/lib/miniflux/client'
import { HOUSE_LAYER_COOKIE, loadHouseEdition, readerDisplayName } from '@/lib/house/edition'
import { loadSuggestion } from '@/lib/house/suggestions'
import { getEditionStore } from '@/lib/personalized/store'
import { loadPersonalizedEdition } from '@/lib/personalized/load'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'
import { formatEditorialDate } from '@/utilities/editorial'

import { answerSuggestion, setHouseLayer } from './actions'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// Loading lives outside the component: it reads the clock and may schedule the stale edition's refresh.
// The house layer never blocks or breaks the reader's own edition.
async function loadHouse(now: number) {
  try {
    const house = await loadHouseEdition(now)
    if (house?.refresh) after(house.refresh)
    return house?.edition ?? null
  } catch (error) {
    console.error('[tu-edicion] house layer failed', { message: String(error) })
    return null
  }
}

async function loadPage(cookieValue: string | undefined) {
  const now = Date.now()

  try {
    const loaded = await loadPersonalizedEdition(cookieValue, { now })
    if (loaded?.refresh) after(loaded.refresh)
    return { failure: null, loaded, now }
  } catch (error) {
    if (error instanceof ReaderTokenRejected)
      return { failure: 'rejected' as const, loaded: null, now }

    // Only a failure to reach panfleto is described as panfleto being down; our own bug is not.
    const unreachable =
      error instanceof ReaderUnavailable ||
      error instanceof MinifluxRequestError ||
      (error instanceof Error && ['AbortError', 'TimeoutError', 'TypeError'].includes(error.name))
    console.error('[tu-edicion] could not build an edition', { message: String(error) })
    return {
      failure: unreachable ? ('unavailable' as const) : ('broken' as const),
      loaded: null,
      now,
    }
  }
}

// New sources from the redacción this reader doesn't follow yet. Optional: never breaks the page.
async function loadNewSources(reader: { key: string; userId: number }, catalog: CatalogCategory[]) {
  try {
    return await loadSuggestion({
      catalog,
      store: getEditionStore(),
      token: reader.key,
      userId: reader.userId,
    })
  } catch (error) {
    console.error('[tu-edicion] suggestions failed', { message: String(error) })
    return null
  }
}

// How much of the house catalog this reader follows (lib/house/layer.ts). Unknown counts as none, so a failure
// shows the band (deduplicated) rather than hiding it.
async function loadOverlap(reader: { key: string }, catalog: CatalogCategory[]) {
  if (catalog.length === 0) return 0
  try {
    const feeds = await minifluxFetchAs<MinifluxFeed[]>(reader.key, '/feeds', { timeoutMs: 5000 })
    return catalogOverlap(catalog, feeds.map((feed) => feed.feed_url || '').filter(Boolean))
  } catch (error) {
    console.error('[tu-edicion] could not read the reader feeds', { message: String(error) })
    return 0
  }
}

async function loadCatalog() {
  try {
    return await loadHouseCatalog()
  } catch (error) {
    console.error('[tu-edicion] catalog failed', { message: String(error) })
    return []
  }
}

// Both editions read the same clock, outside render.
async function loadPageWithHouse(cookieValue: string | undefined, reader: { key: string; userId: number; username: string }) {
  const now = Date.now()
  const catalog = await loadCatalog()
  return Promise.all([
    loadPage(cookieValue),
    loadHouse(now),
    loadNewSources(reader, catalog),
    readerDisplayName(reader),
    loadOverlap(reader, catalog),
  ])
}

export default async function PersonalizedEditionPage({
  searchParams,
}: {
  searchParams: Promise<{ bienvenida?: string; fuentes?: string }>
}) {
  const cookieStore = await cookies()
  const cookieValue = cookieStore.get(SESSION_COOKIE)?.value
  const reader = resolvePersonalizedReader(cookieValue)
  if (!reader) redirect('/')

  const { bienvenida, fuentes } = await searchParams
  const houseMode = parseHouseLayer(cookieStore.get(HOUSE_LAYER_COOKIE)?.value)
  const [{ failure, loaded, now }, house, suggestion, displayName, overlap] = await loadPageWithHouse(cookieValue, reader)
  if (failure === 'rejected') redirect('/tu-edicion/salir')

  const edition = loaded?.edition
  const builtAt = loaded?.builtAt ?? now
  const lead = edition?.front[0]
  const houseStories = house && edition ? houseBandStories({ house, mode: houseMode, overlap, own: edition }) : []
  return (
    <div className="newspaper-home">
      <section className="front-context ep-container" aria-label="Tu edición">
        <p>{formatEditorialDate(new Date(now).toISOString(), { weekday: 'long' })}</p>
        <h1>Tu edición</h1>
        {edition && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <p>
              Hecha con tus fuentes: {edition.storyCount} historias de las últimas 24 horas, arriba
              las que publicaron varios de tus medios. Actualizada{' '}
              {formatAge(new Date(builtAt).toISOString(), now)}.
            </p>
            <RefreshEditionButton />
          </div>
        )}
        <form action="/salir" method="post">
          <p>
            Conectado como <strong>{displayName}</strong> ·{' '}
            <Link href="/conectar">Conecta tu asistente</Link> ·{' '}
            <button className="underline" type="submit">
              Salir
            </button>
          </p>
        </form>
      </section>

      {fuentes && (
        <p className="suggestion-band ep-container" role="status">
          {fuentes === 'error'
            ? 'No pudimos agregar esas fuentes ahora mismo. Inténtalo de nuevo en un momento.'
            : `Agregamos ${fuentes} ${fuentes === '1' ? 'fuente' : 'fuentes'}: aparecerán en tu edición en un par de minutos.`}
        </p>
      )}
      {suggestion && !fuentes && <SuggestionBand answer={answerSuggestion} suggestion={suggestion} />}

      {!edition ? (
        <section className="empty-state ep-container">
          <p>
            {failure === 'unavailable'
              ? 'panfleto no está respondiendo ahora mismo, así que no pudimos armar tu edición. Tu cuenta está bien. Vuelve a intentarlo en unos minutos.'
              : 'Algo falló de nuestro lado al armar tu edición. Vuelve a intentarlo en unos minutos.'}
          </p>
        </section>
      ) : !lead ? (
        // Never an empty Portada: while a new reader's sources arrive (or if they publish nothing), the
        // Edición Panfleto fills the page.
        <>
          <section className="empty-state ep-container">
            <p>
              {bienvenida
                ? `Estamos suscribiendo tus ${bienvenida} fuentes. Tu edición aparece en un par de minutos; mientras, la Edición Panfleto.`
                : 'Tus fuentes no publicaron nada en las últimas 24 horas. Mientras, la Edición Panfleto.'}{' '}
              <Link href="/bienvenida">Elegir fuentes</Link>
            </p>
          </section>
          {house && <EditionFront base="/edicion" edition={house} now={now} />}
        </>
      ) : (
        <>
          <HouseBand hide={setHouseLayer} now={now} stories={houseStories} />
          <EditionFront base="/tu-edicion" edition={edition} now={now} />
          {houseMode === 'off' && (
            <form action={setHouseLayer} className="ep-container house-band__restore">
              <input name="show" type="hidden" value="1" />
              <button className="underline" type="submit">
                Mostrar la Edición Panfleto en mi portada
              </button>
            </form>
          )}

          <EarlierDays before={new Date(edition.generatedAt).getTime() - DAY_MS} />
        </>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: 'Tu edición',
}
