import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { type CatalogCategory, loadHouseCatalog } from '@/lib/house/catalog'

// The public catalog of sources behind the Edición Panfleto: what the redacción reads, by category. Each feed
// has an anchor (#f-<id>) the house edition's source names link to.
export const revalidate = 3600

export default async function SourcesCatalogPage() {
  let catalog: CatalogCategory[] = []
  try {
    catalog = await loadHouseCatalog()
  } catch (error) {
    console.error('[fuentes] catalog failed', { message: String(error) })
  }
  const total = catalog.reduce((sum, category) => sum + category.feeds.length, 0)

  return (
    <div className="ep-container">
      <section className="front-context">
        <p>Fuentes</p>
        <h1>Lo que lee la redacción.</h1>
        <p>
          {total > 0 ? `${total} medios en ${catalog.length} secciones. ` : ''}
          Cada uno verificado a mano: que su feed traiga el texto completo, sin anuncios disfrazados. Con
          tu cuenta empiezas con estos y{' '}
          <Link href="/unete?volver=/tu-edicion" prefetch={false}>
            eliges cuáles conservar
          </Link>
          .
        </p>
      </section>

      {catalog.length === 0 ? (
        <section className="empty-state">
          <p>El catálogo no está disponible en este momento. Vuelve en unos minutos.</p>
        </section>
      ) : (
        <div className="source-catalog">
          {catalog.map((category) => (
            <section className="source-catalog__section" key={category.title}>
              <h2>{category.title}</h2>
              <ul>
                {category.feeds.map((feed) => (
                  <li id={`f-${feed.id}`} key={feed.id}>
                    {feed.siteUrl ? (
                      <a href={feed.siteUrl} rel="noopener noreferrer" target="_blank">
                        {feed.title}
                      </a>
                    ) : (
                      feed.title
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Los medios que sigue la redacción de Panfleto, por sección.',
  title: 'Fuentes',
}
