import React from 'react'

import type { Suggestion } from '@/lib/house/suggestions'

// "3 fuentes nuevas en Tecnología": the redacción added sources this reader doesn't follow. Offered once,
// never subscribed silently; both buttons mark them seen.
export function SuggestionBand({
  answer,
  suggestion,
}: {
  answer: (formData: FormData) => void
  suggestion: Suggestion
}) {
  const count = suggestion.feeds.length + suggestion.more
  const names = suggestion.feeds.map((feed) => feed.title).join(', ')

  return (
    <section aria-label="Fuentes nuevas" className="suggestion-band ep-container">
      <p>
        <strong>
          {count} {count === 1 ? 'fuente nueva' : 'fuentes nuevas'} en {suggestion.category}
        </strong>{' '}
        que la redacción empezó a seguir: {names}
        {suggestion.more > 0 ? ` y ${suggestion.more} más` : ''}.
      </p>
      <form action={answer} className="suggestion-band__actions">
        {suggestion.feeds.map((feed) => (
          <input key={feed.id} name="feed" type="hidden" value={feed.id} />
        ))}
        <button className="suggestion-band__add" name="add" type="submit" value="1">
          Agregarlas
        </button>
        <button className="underline" name="add" type="submit" value="0">
          Ahora no
        </button>
      </form>
    </section>
  )
}
