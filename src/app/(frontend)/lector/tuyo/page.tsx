import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import React from 'react'

import { River } from '@/components/Lector/River'
import { loadReaderRiver } from '@/lib/lector/sources'
import type { RiverItem } from '@/lib/lector/river'
import { isUnauthorizedError } from '@/lib/personalized/reader'
import { resolvePersonalizedReader } from '@/lib/personalized/resolver'
import { SESSION_COOKIE } from '@/lib/personalized/session'

export const dynamic = 'force-dynamic'

const FULL_READER_HREF = 'https://app.panfleto.com.mx/unread'

// Lector, signed in: the reader's own river, newest first, unread marked. Same account as the full reader.
export default async function ReaderLectorPage() {
  const reader = resolvePersonalizedReader((await cookies()).get(SESSION_COOKIE)?.value)
  if (!reader) redirect('/tu-edicion/conectar?volver=/lector')

  let items: RiverItem[] | null = null
  try {
    items = await loadReaderRiver(reader.key)
  } catch (error) {
    if (isUnauthorizedError(error)) redirect('/tu-edicion/salir')
    console.error('[lector] reader river failed', { message: String(error) })
  }

  const unread = items?.filter((item) => item.unread).length ?? 0

  return (
    <div className="ep-container">
      <section className="front-context lector-context">
        <p>Tu lector</p>
        <h1>Tus fuentes, en orden.</h1>
        <p>
          {items ? `${unread} sin leer de las últimas ${items.length}. ` : ''}
          Para marcar, guardar y administrar tus fuentes,{' '}
          <a href={FULL_READER_HREF} rel="noopener">
            abre el lector completo →
          </a>
        </p>
      </section>

      {items === null ? (
        <section className="empty-state">
          <p>
            panfleto no está respondiendo ahora mismo. Tu cuenta está bien: vuelve a intentarlo en unos
            minutos.
          </p>
        </section>
      ) : items.length ? (
        <River items={items} />
      ) : (
        <section className="empty-state">
          <p>
            Tu lector está vacío. <a href="https://app.panfleto.com.mx/subscribe">Agrega una fuente</a>{' '}
            o vuelve a la <Link href="/">portada</Link>.
          </p>
        </section>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: 'Tu lector',
}
