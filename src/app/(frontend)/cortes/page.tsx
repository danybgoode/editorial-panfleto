import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { CorteStories } from '@/components/Cortes/CorteStories'
import { longDate, corteName } from '@/lib/cortes/plan'
import { publishedCortes } from '@/lib/cortes/store'

// Always the latest edition, at one address, and the ones before it. Regenerated every two minutes, not per visit.
export const revalidate = 120

export default async function CortesPage() {
  const cortes = await publishedCortes(30)
  const latest = cortes.find((corte) => corte.kind !== 'alcance')
  const others = cortes.filter((corte) => corte !== latest)

  return (
    <div className="ep-container corte">
      <header className="front-context">
        <p>Los cortes</p>
        <h1>{latest ? `${corteName(latest)}, ${longDate(latest.at.slice(0, 10))}` : 'Tres veces al día, lo que publicó cada medio.'}</h1>
        <p>La matutina a las 7:10, La sobremesa a las 15:10 y El cierre a las 21:10; a las 13:10 y a las 18:10, lo mejor de una sección. Cada historia dice quién la publicó.</p>
      </header>
      {latest ? (
        <CorteStories corte={latest} />
      ) : (
        <p className="corte__empty">
          El primero está por salir. Mientras, la <Link href="/">portada</Link> tiene lo de las últimas 24 horas.
        </p>
      )}
      {others.length > 0 && (
        <section className="corte__archive">
          <h2>Anteriores</h2>
          <ul>
            {others.map((corte) => (
              <li key={corte.id}>
                <Link href={`/cortes/${corte.id}`} prefetch={false}>
                  {corte.items[0].title}
                </Link>
                <span>
                  {corteName(corte)}, {longDate(corte.at.slice(0, 10))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const description = 'Las noticias de hoy en tres ediciones: la mañana, después de comer y el cierre del día. Cada historia dice qué medios la publicaron.'
const title = 'Las noticias de hoy, en tres ediciones · Panfleto'

export const metadata: Metadata = {
  alternates: { canonical: '/cortes', types: { 'application/rss+xml': '/cortes/rss.xml' } },
  description,
  openGraph: { description, title, url: '/cortes' },
  title,
}
