import Link from 'next/link'
import React from 'react'

import { formatRiverTime, groupRiverByDay, type RiverItem } from '@/lib/lector/river'

// The Lector's list: one line per story, grouped by day, time · source · headline. Dense on purpose: it's
// the "everything, in order" counterpart to the Portada's edited front page.
export const River: React.FC<{ items: RiverItem[]; now?: number }> = ({ items, now }) => {
  const days = groupRiverByDay(items, now)

  return (
    <div className="lector-river">
      {days.map((day) => (
        <section className="lector-river__day" key={day.label}>
          <h2 className="lector-river__label">{day.label}</h2>
          <ol className="lector-river__list">
            {day.items.map((item) => (
              <li className={item.unread ? 'lector-river__row is-unread' : 'lector-river__row'} key={item.key}>
                <time className="lector-river__time" dateTime={item.publishedAt}>
                  {formatRiverTime(item.publishedAt)}
                </time>
                <span className="lector-river__source">{item.source}</span>
                {item.external ? (
                  <a className="lector-river__title" href={item.href} rel="noopener">
                    {item.title}
                  </a>
                ) : (
                  <Link className="lector-river__title" href={item.href} prefetch={false}>
                    {item.title}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}
