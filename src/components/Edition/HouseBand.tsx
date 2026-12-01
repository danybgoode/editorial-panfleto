import React from 'react'

import { StoryCard } from '@/components/Editorial/StoryCard'
import type { Edition } from '@/lib/personalized/ranking'

const BAND_STORIES = 4

// The Edición Panfleto as a layer over a reader's own Portada: its top stories in one band, always current
// because it reads the house edition live rather than a copy of its sources.
export function HouseBand({
  edition,
  hide,
  now,
}: {
  edition: Edition
  hide: (formData: FormData) => void
  now: number
}) {
  const stories = edition.front.slice(0, BAND_STORIES)
  if (stories.length === 0) return null

  return (
    <section aria-labelledby="edicion-panfleto" className="edition-band house-band">
      <div className="ep-container">
        <div className="edition-band__head">
          <h2 id="edicion-panfleto">De la Edición Panfleto</h2>
          <form action={hide}>
            <input name="show" type="hidden" value="0" />
            <button className="underline" type="submit">
              Ocultar
            </button>
          </form>
        </div>
        <div className="edition-row">
          {stories.map((story) => (
            <StoryCard base="/edicion" key={story.url} now={now} showSummary={false} story={story} />
          ))}
        </div>
      </div>
    </section>
  )
}
