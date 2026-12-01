import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { River } from '@/components/Lector/River'
import { loadHouseRiver } from '@/lib/lector/sources'

// Lector, signed out: the house catalog in the order it happened. Static and shared by every anonymous
// visitor; a signed-in reader asking for /lector is rewritten to /lector/tuyo by the proxy.
export const dynamic = 'force-static'
export const revalidate = 300

export default async function LectorPage() {
  const items = await loadHouseRiver()

  return (
    <div className="ep-container">
      <section className="front-context lector-context">
        <p>Lector</p>
        <h1>Todo, en el orden en que pasó.</h1>
        <p>
          Lo que publica la redacción y lo que llega de las fuentes que verificamos, sin algoritmo.
          ¿Prefieres tus propios medios?{' '}
          <Link href="/unete?volver=/lector" prefetch={false}>
            Crea tu cuenta
          </Link>{' '}
          y este lector se arma con tus fuentes.
        </p>
      </section>

      {items.length ? (
        <River items={items} />
      ) : (
        <section className="empty-state">
          <p>Todavía no hay nada que leer. Vuelve en un rato.</p>
        </section>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Todas las noticias de Panfleto en orden cronológico, sin algoritmo.',
  title: 'Lector',
}
