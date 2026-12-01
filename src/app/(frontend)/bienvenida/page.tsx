import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { SourcePicker } from '@/components/Edition/SourcePicker'
import { type CatalogCategory, loadHouseCatalog } from '@/lib/house/catalog'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

import { confirmSources } from './actions'

export const dynamic = 'force-dynamic'

// A new reader's first screen (Panfleto consolidation P4): the redacción's sources, prefilled, to accept as
// they are or edit. Never an empty feed: until they confirm, their Portada shows the Edición Panfleto.
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const reader = resolvePersonalizedReader((await cookies()).get(SESSION_COOKIE)?.value)
  if (!reader) redirect('/tu-edicion/conectar?volver=/bienvenida')

  const { error } = await searchParams
  let catalog: CatalogCategory[] = []
  try {
    catalog = await loadHouseCatalog()
  } catch (loadError) {
    console.error('[bienvenida] catalog failed', { message: String(loadError) })
  }

  return (
    <div className="ep-container">
      <section className="front-context">
        <p>Bienvenida</p>
        <h1>Arma tu edición.</h1>
        <p>
          Estas son las fuentes que verifica la redacción. Marcamos las secciones que ya estabas leyendo;
          quita o agrega lo que quieras. Tu portada y tu lector se arman con lo que elijas.
        </p>
      </section>

      {error === 'caido' && (
        <p className="empty-state" role="alert">
          No pudimos guardar tus fuentes ahora mismo. Tu cuenta está bien: inténtalo de nuevo en un momento.
        </p>
      )}

      {catalog.length > 0 ? (
        <SourcePicker action={confirmSources} catalog={catalog} />
      ) : (
        <section className="empty-state">
          <p>
            El catálogo no está disponible en este momento. Puedes <Link href="/tu-edicion">ir a tu edición</Link>{' '}
            y volver a <Link href="/bienvenida">elegir tus fuentes</Link> más tarde.
          </p>
        </section>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: 'Arma tu edición',
}
