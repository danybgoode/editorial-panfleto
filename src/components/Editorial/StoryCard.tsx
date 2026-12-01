import Link from 'next/link'
import React from 'react'

import { isUsableImageUrl } from '@/lib/personalized/images'
import type { EditionStory } from '@/lib/personalized/ranking'
import { cn } from '@/utilities/ui'

import { StoryImage } from './StoryImage'

// ArticleCard's sibling for the personalized edition: the same newspaper classes, for a story that lives in
// the reader's own feeds rather than in Payload, so it links out to the publisher.

export const safeHref = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined)

// Which edition a card belongs to: the reader's own (private, signed in) or the house edition on the public
// front page. Only the links differ: a house story opens the public reader view, a house source the catalog.
export type EditionBase = '/edicion' | '/tu-edicion'

export const sourceHref = (feedId: number, base: EditionBase = '/tu-edicion') =>
  base === '/edicion' ? `/fuentes#f-${feedId}` : `/tu-edicion/fuente/${feedId}`

export const articleHref = (id: number, base: EditionBase = '/tu-edicion') => `${base}/articulo/${id}`

// A source's name links to its page; the arrow beside it opens the story at the publisher.
export function SourceByline({
  base,
  feedId,
  feedTitle,
  url,
}: {
  base?: EditionBase
  feedId?: number
  feedTitle: string
  url?: string
}) {
  const href = url ? safeHref(url) : undefined
  return (
    <span className="source-byline">
      {feedId ? (
        <Link className="source-byline__name" href={sourceHref(feedId, base)} prefetch={false}>
          {feedTitle}
        </Link>
      ) : (
        feedTitle
      )}
      {href && (
        <a
          aria-label={`Abrir en ${feedTitle}`}
          className="source-byline__out"
          href={href}
          rel="noopener noreferrer"
          target="_blank"
          title="Abrir en el sitio original"
        >
          ↗
        </a>
      )}
    </span>
  )
}

export const formatAge = (publishedAt: string, now: number) => {
  const minutes = Math.max(0, Math.round((now - new Date(publishedAt).getTime()) / 60_000))
  if (Number.isNaN(minutes)) return ''
  if (minutes < 60) return `hace ${minutes} min`
  return `hace ${Math.round(minutes / 60)} h`
}

// Which signal placed the story, as the spike's rendered edition showed it.
export function StorySignals({ base, story }: { base?: EditionBase; story: EditionStory }) {
  const commentsHref = safeHref(story.commentsUrl)
  const reasons: React.ReactNode[] = []

  if (story.sourceFeeds && story.sourceFeeds.length > 1) {
    reasons.push(
      <React.Fragment key="sources">
        {story.sourceFeeds.length} medios:{' '}
        {story.sourceFeeds.map((source, index) => (
          <React.Fragment key={source.feedId}>
            {index > 0 && ', '}
            <Link href={sourceHref(source.feedId, base)} prefetch={false}>
              {source.title}
            </Link>
          </React.Fragment>
        ))}
      </React.Fragment>,
    )
  } else if (story.sources.length > 1)
    reasons.push(`${story.sources.length} medios: ${story.sources.join(', ')}`)
  if (story.comments > 0) {
    reasons.push(
      commentsHref ? (
        <a href={commentsHref} key="hn" rel="noopener noreferrer" target="_blank">
          {story.comments} comentarios en HN
        </a>
      ) : (
        `${story.comments} comentarios en HN`
      ),
    )
  }
  if (reasons.length === 0) reasons.push('reciente')

  return (
    <p className="editorial-byline">
      <span>
        Por qué está aquí:{' '}
        {reasons.map((reason, index) => (
          <React.Fragment key={index}>
            {index > 0 && ' · '}
            {reason}
          </React.Fragment>
        ))}
      </span>
    </p>
  )
}

export function StoryCard({
  base,
  className,
  now,
  placeholder = true,
  showImage = true,
  showSummary = true,
  story,
  variant = 'compact',
}: {
  base?: EditionBase
  className?: string
  now: number
  // Show one of our placeholders when the story has no usable picture (false: no image slot at all).
  placeholder?: boolean
  showImage?: boolean
  showSummary?: boolean
  story: EditionStory
  // list: a row with a small square picture on the right, at every width.
  variant?: 'compact' | 'lead' | 'list' | 'stream'
}) {
  const href = safeHref(story.url)
  const storyHref = story.id ? articleHref(story.id, base) : href

  return (
    <article
      className={cn(
        'editorial-card group',
        variant === 'lead' && 'editorial-card--lead',
        variant === 'stream' && 'editorial-card--stream',
        variant === 'list' && 'editorial-card--list',
        className,
      )}
    >
      {showImage && storyHref && (placeholder || isUsableImageUrl(story.imageUrl)) && (
        <Link
          aria-label={story.title}
          className="editorial-card__image"
          href={storyHref}
          tabIndex={-1}
        >
          <StoryImage
            eager={variant === 'lead'}
            placeholder={placeholder}
            seed={String(story.id ?? story.url)}
            src={story.imageUrl}
          />
        </Link>
      )}
      <div className="editorial-card__body">
        <div className="editorial-meta-row">
          <span className="editorial-kicker">{story.category}</span>
        </div>
        <h2 className="editorial-card__headline">
          {story.id ? (
            <Link href={articleHref(story.id, base)}>{story.title}</Link>
          ) : href ? (
            <a href={href} rel="noopener noreferrer" target="_blank">
              {story.title}
            </a>
          ) : (
            story.title
          )}
        </h2>
        {showSummary && story.excerpt && <p className="editorial-card__summary">{story.excerpt}</p>}
        <div className="editorial-byline">
          <SourceByline base={base} feedId={story.feedId} feedTitle={story.feedTitle} url={story.url} />
          <time dateTime={story.publishedAt}>{formatAge(story.publishedAt, now)}</time>
        </div>
        <StorySignals base={base} story={story} />
      </div>
    </article>
  )
}
