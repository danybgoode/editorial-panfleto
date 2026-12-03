import Link from 'next/link'
import React from 'react'

import type { Corte } from '@/lib/cortes/plan'

export function CorteStories({ corte }: { corte: Corte }) {
  return (
    <ol className="corte__stories" data-count={corte.items.length}>
      {corte.items.map((item) => (
        <li key={item.sourceUrl}>
          <h2>
            {item.entryId ? (
              <Link href={`/edicion/articulo/${item.entryId}`} prefetch={false}>
                {item.title}
              </Link>
            ) : (
              <a href={item.sourceUrl} rel="noopener noreferrer" target="_blank">
                {item.title}
              </a>
            )}
          </h2>
          <p>
            {item.outlets.length > 1 ? `Lo publicaron ${item.outlets.length} medios: ` : 'Lo publicó '}
            {item.outlets.map((outlet, i) => (
              <React.Fragment key={outlet.name}>
                {i > 0 && ', '}
                <Link href={`/fuentes#f-${outlet.feedId}`} prefetch={false}>
                  {outlet.name}
                </Link>
              </React.Fragment>
            ))}
            .{' '}
            <a href={item.sourceUrl} rel="noopener noreferrer" target="_blank">
              Ir al original en {item.sourceName}
            </a>
          </p>
        </li>
      ))}
    </ol>
  )
}
