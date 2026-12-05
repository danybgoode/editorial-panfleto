import Link from 'next/link'
import React from 'react'

import { articleHref, type EditionBase, SourceByline, sourceHref } from '@/components/Editorial/StoryCard'
import type { EditionStory } from '@/lib/personalized/ranking'

// The edition's two signals, named for what they measure:
// - conversation: stories with the most comments (Hacker News, dev.to, Panfleto threads);
// - agreement: the same story published by more than one outlet.
// Each comes as a rail (a ranked list beside the lead) and the agreement one also as a band across the page.

const storyHref = (story: EditionStory, base: EditionBase) => (story.id ? articleHref(story.id, base) : story.url)

export const conversationTitle = (scope?: string) =>
  scope ? `La conversación en ${scope}` : 'Donde está la conversación'

export const readTitle = (scope?: string) => (scope ? `Lo más leído en ${scope}` : 'Lo más leído en Panfleto')

export const agreementTitle = (base: EditionBase, scope?: string) =>
  `${base === '/edicion' ? 'Coinciden varios medios' : 'Coinciden tus medios'}${scope ? ` en ${scope}` : ''}`

export const agreementDek = (base: EditionBase) =>
  base === '/edicion'
    ? 'La misma historia, publicada por más de una de nuestras fuentes'
    : 'La misma historia, publicada por más de una de tus fuentes'

const commentsLabel = (story: EditionStory) => {
  const n = story.comments
  const where = /news\.ycombinator\.com/.test(story.commentsUrl)
    ? ' en Hacker News'
    : /dev\.to/.test(story.commentsUrl)
      ? ' en dev.to'
      : ''
  return `${n} ${n === 1 ? 'comentario' : 'comentarios'}${where}`
}

export function RailList({
  base,
  kind,
  stories,
  title,
}: {
  base: EditionBase
  kind: 'agreement' | 'conversation' | 'read'
  stories: Array<EditionStory & { reads?: number }>
  title: string
}) {
  if (stories.length === 0) return null
  return (
    <div className="story-rail">
      <h2 className="rail-title">{title}</h2>
      <ol className="ranked-list">
        {stories.map((story, index) => (
          <li key={story.url}>
            <span aria-hidden className="ranked-list__n">
              {index + 1}
            </span>
            <div>
              <Link className="ranked-list__title" href={storyHref(story, base)} prefetch={false}>
                {story.title}
              </Link>
              <p className="editorial-byline">
                {kind === 'read' ? (
                  <>
                    <SourceByline base={base} feedId={story.feedId} feedTitle={story.feedTitle} />
                    {story.reads ? <span>{story.reads} lecturas</span> : null}
                  </>
                ) : kind === 'conversation' ? (
                  <>
                    <SourceByline base={base} feedId={story.feedId} feedTitle={story.feedTitle} />
                    <span>{commentsLabel(story)}</span>
                  </>
                ) : (
                  <span>
                    {story.sources.length} medios
                    {(story.sourceFeeds || []).length > 0 &&
                      `: ${(story.sourceFeeds || [])
                        .slice(0, 3)
                        .map((source) => source.title)
                        .join(', ')}`}
                  </span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function AgreementBand({
  base,
  stories,
  title,
}: {
  base: EditionBase
  stories: EditionStory[]
  title?: string
}) {
  if (stories.length === 0) return null
  return (
    <section aria-labelledby="varios-medios" className="edition-band">
      <div className="ep-container">
        <div className="edition-band__head">
          <h2 id="varios-medios">{title || agreementTitle(base)}</h2>
          <p>{agreementDek(base)}</p>
        </div>
        <div className="edition-band__items">
          {stories.map((story) => (
            <article className="edition-band__item" key={story.url}>
              <span className="editorial-kicker">{story.sources.length} medios</span>
              <h3 className="editorial-card__headline">
                <Link href={storyHref(story, base)} prefetch={false}>
                  {story.title}
                </Link>
              </h3>
              {story.excerpt && <p className="editorial-card__summary">{story.excerpt}</p>}
              <div className="source-chips">
                {(story.sourceFeeds || []).map((source) => (
                  <Link href={sourceHref(source.feedId, base)} key={source.feedId} prefetch={false}>
                    {source.title}
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
