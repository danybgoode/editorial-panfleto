import React from 'react'

import { StoryCard } from '@/components/Editorial/StoryCard'
import type { EditionStory } from '@/lib/personalized/ranking'

// The Edición Panfleto as a layer over a reader's own Portada: the house stories their own edition doesn't
// already carry (lib/house/layer.ts decides which, and whether to show the band at all).
export function HouseBand({
  hide,
  now,
  stories,
}: {
  hide: (formData: FormData) => void
  now: number
  stories: EditionStory[]
}) {
  if (stories.length === 0) return null

  return (
    <section aria-labelledby="edicion-panfleto" className="edition-band house-band">
      <div className="ep-container">
        <div className="edition-band__head">
          <h2 id="edicion-panfleto">También en la Edición Panfleto</h2>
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
