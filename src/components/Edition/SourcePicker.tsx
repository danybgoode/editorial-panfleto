'use client'

import React from 'react'

import { Button } from '@/components/ui/button'
import type { CatalogCategory } from '@/lib/house/catalog'
import { parseSignals, preselectedSections, type ReadingSignals, SIGNALS_KEY } from '@/lib/house/signals'

// The sign-up picker: every section of the redacción's catalog with its sources, prefilled from what this
// visitor read before signing up (or everything, if nothing). One button accepts; anything can be changed.
export const SourcePicker: React.FC<{
  action: (formData: FormData) => void
  catalog: CatalogCategory[]
}> = ({ action, catalog }) => {
  const sections = React.useMemo(() => catalog.map((category) => category.title), [catalog])
  const [signals, setSignals] = React.useState<ReadingSignals>({})
  const [chosen, setChosen] = React.useState<Set<number>>(
    () => new Set(catalog.flatMap((category) => category.feeds.map((feed) => feed.id))),
  )
  const [open, setOpen] = React.useState<string | null>(null)

  React.useEffect(() => {
    let read: ReadingSignals = {}
    try {
      read = parseSignals(window.localStorage.getItem(SIGNALS_KEY))
    } catch {
      read = {}
    }
    setSignals(read)
    const keep = preselectedSections(sections, read)
    setChosen(
      new Set(
        catalog.filter((category) => keep.has(category.title)).flatMap((category) => category.feeds.map((f) => f.id)),
      ),
    )
  }, [catalog, sections])

  const toggleFeed = (id: number) =>
    setChosen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleSection = (category: CatalogCategory, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current)
      for (const feed of category.feeds) {
        if (on) next.add(feed.id)
        else next.delete(feed.id)
      }
      return next
    })

  // Sections they read first, then the rest in catalog order.
  const ordered = [...catalog].sort((a, b) => (signals[b.title] || 0) - (signals[a.title] || 0))

  return (
    <form action={action} className="source-picker">
      {ordered.map((category) => {
        const ids = category.feeds.map((feed) => feed.id)
        const count = ids.filter((id) => chosen.has(id)).length
        const read = signals[category.title] || 0
        return (
          <fieldset className="source-picker__section" key={category.title}>
            <div className="source-picker__head">
              <label>
                <input
                  checked={count === ids.length}
                  onChange={(event) => toggleSection(category, event.target.checked)}
                  ref={(input) => {
                    if (input) input.indeterminate = count > 0 && count < ids.length
                  }}
                  type="checkbox"
                />{' '}
                <strong>{category.title}</strong>
              </label>
              <span className="source-picker__hint">
                {read > 0 ? `leíste ${read}` : `${count}/${ids.length}`}
              </span>
              <button
                aria-expanded={open === category.title}
                className="source-picker__more"
                onClick={() => setOpen(open === category.title ? null : category.title)}
                type="button"
              >
                {open === category.title ? 'Ocultar' : 'Ver fuentes'}
              </button>
            </div>
            {open === category.title && (
              <ul>
                {category.feeds.map((feed) => (
                  <li key={feed.id}>
                    <label>
                      <input checked={chosen.has(feed.id)} onChange={() => toggleFeed(feed.id)} type="checkbox" />{' '}
                      {feed.title}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
        )
      })}

      {[...chosen].map((id) => (
        <input key={id} name="feed" type="hidden" value={id} />
      ))}

      <fieldset className="source-picker__section">
        <label className="source-picker__own" htmlFor="own">
          <strong>Tus propias fuentes</strong> (opcional): pega la dirección de cualquier sitio o feed, una por
          línea. Buscamos su feed por ti.
        </label>
        <textarea id="own" name="own" placeholder="https://www.ejemplo.mx" rows={3} />
      </fieldset>

      <div className="source-picker__actions">
        <Button type="submit">Así está bien ({chosen.size} fuentes)</Button>
        <span className="source-picker__hint">Puedes cambiarlas cuando quieras desde tu lector.</span>
      </div>
    </form>
  )
}
