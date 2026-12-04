import Link from 'next/link'
import React, { Suspense } from 'react'

import { ArticleComments } from '@/components/Editorial/ArticleComments'
import { ArticleQuickActions } from '@/components/Editorial/ArticleQuickActions'
import { PaywallRail } from '@/components/Editorial/PaywallRail'
import { ReaderBody } from '@/components/Editorial/ReaderBody'
import { RelatedStories } from '@/components/Editorial/RelatedStories'
import { SourceEmbed } from '@/components/Editorial/SourceEmbed'
import { SourceEmbedGate } from '@/components/Editorial/SourceEmbedGate'
import { type EditionBase, StorySignals } from '@/components/Editorial/StoryCard'
import { commentSourceLabel, fetchArticleCommentThread } from '@/lib/comments/thread'
import { hostOf } from '@/lib/personalized/aggregator'
import type { Edition, EditionStory } from '@/lib/personalized/ranking'
import { fetchReaderArticle } from '@/lib/personalized/reader'
import { formatEditorialDateTime } from '@/utilities/editorial'
import { ReadBeacon } from './ReadBeacon'

// The in-site reader view of one Miniflux entry: cleaned full text, the paywall rail, the discussion. Shared
// by the reader's own edition (/tu-edicion/articulo, read with their key) and the house edition
// (/edicion/articulo, read with the house key). `invite` is what the house view adds under the text.

export async function loadReaderArticle(
  token: string,
  entryId: number,
  loadContext: (now: number) => Promise<{ edition?: Edition } | null>,
) {
  const now = Date.now()
  const article = await fetchReaderArticle(token, entryId)

  let matchedStory: EditionStory | undefined
  let relatedStories: EditionStory[] = []

  try {
    const loaded = await loadContext(now)
    if (loaded?.edition) {
      const allStories = [
        ...loaded.edition.front,
        ...loaded.edition.sections.flatMap((sec) => sec.stories),
      ]
      matchedStory = allStories.find(
        (s) => s.id === entryId || (s.url && s.url === article.url),
      )
      relatedStories = loaded.edition.front
        .filter((s) => s.id !== entryId && s.url !== article.url)
        .slice(0, 4)
    }
  } catch (editionError) {
    console.warn('[articulo] could not load background edition for article context:', editionError)
  }

  const discussionUrl = matchedStory?.commentsUrl || article.commentsUrl
  const comments = await fetchArticleCommentThread(discussionUrl, article.url).catch((error) => {
    console.warn('[articulo] could not load comments:', error)
    return null
  })

  return { article, comments, discussionUrl, matchedStory, now, relatedStories }
}

export function ReaderArticle({
  back,
  base,
  data,
  entryId,
  invite,
}: {
  back: { href: string; label: string }
  base: EditionBase
  data: Awaited<ReturnType<typeof loadReaderArticle>>
  entryId: number
  invite?: React.ReactNode
}) {
  const { article, comments, discussionUrl, matchedStory, now, relatedStories } = data
  const commentsHref = comments
    ? '#article-comments'
    : discussionUrl || undefined
  const sourceLabel = comments
    ? commentSourceLabel(comments.source, comments.commentsUrl)
    : article.feedTitle || 'la fuente'
  // We could not bring the text in (a teaser, a blocked scrape, a body that was only links): offer the
  // publisher's own page instead of a dead end.
  const needsSource = article.isThin || !article.content
  // Through an aggregator the feed is Techmeme but the page is the cited publisher's, so name the host.
  const publisherLabel = article.permalinkUrl
    ? hostOf(article.url) || 'la fuente'
    : article.feedTitle || hostOf(article.url) || 'la fuente'

  return (
    <article className="article-page">
      <ReadBeacon url={article.url} />
      <header className="article-header ep-container">
        <Link className="tu-edicion-back-link" href={back.href}>
          ← Volver a {back.label}
        </Link>
        <div className="article-header__meta">
          <span className="editorial-kicker">{article.categoryTitle}</span>
        </div>
        <h1>{article.title}</h1>
        <div className="article-byline">
          <span>{article.feedTitle}</span>
          {article.author && <span>Por {article.author}</span>}
          {article.publishedAt && (
            <time dateTime={article.publishedAt}>
              {formatEditorialDateTime(article.publishedAt)}
            </time>
          )}
          <span>{article.readingTime} min de lectura</span>
        </div>
        {matchedStory && <StorySignals base={base} story={matchedStory} />}
      </header>

      <div className="article-layout ep-container">
        <aside aria-label="Acciones del artículo" className="article-share">
          <Link className="tu-edicion-back-link" href={back.href}>
            ← Portada
          </Link>
          {base === '/tu-edicion' && (
            <a
              className="tu-edicion-source-link text-xs underline"
              href={`https://app.panfleto.com.mx/entry/${entryId}`}
              rel="noopener noreferrer"
              target="_blank"
              title="Abrir en Mi Lector"
            >
              Ver en Mi Lector ↗
            </a>
          )}
          <a
            className="tu-edicion-source-link text-xs underline"
            href={article.url}
            rel="noopener noreferrer"
            target="_blank"
            title="Abrir en fuente original"
          >
            Fuente original ↗
          </a>
          {article.permalinkUrl && (
            <a
              className="tu-edicion-source-link text-xs underline"
              href={article.permalinkUrl}
              rel="noopener noreferrer"
              target="_blank"
              title="Abrir el permalink del agregador"
            >
              Visto en {article.feedTitle} ↗
            </a>
          )}
          {commentsHref && (
            <a
              className="article-share__comments tu-edicion-source-link text-xs underline"
              href={commentsHref}
              rel={comments ? undefined : 'noopener noreferrer'}
              target={comments ? undefined : '_blank'}
            >
              {comments
                ? `Comentarios (${comments.thread.totalComments}) ↓`
                : 'Comentarios ↗'}
            </a>
          )}
        </aside>

        <div className="article-body-wrap">
          {article.content && <ReaderBody html={article.content} />}

          {needsSource ? (
            <Suspense
              fallback={<SourceEmbed sourceLabel={publisherLabel} url={article.url} verdict="pending" />}
            >
              <SourceEmbedGate sourceLabel={publisherLabel} url={article.url} />
            </Suspense>
          ) : (
            <PaywallRail articleURL={article.url} />
          )}

          {invite}

          {comments && (
            <div id="article-comments">
              <ArticleComments
                comments={comments.thread.children}
                commentsUrl={comments.commentsUrl}
                sourceLabel={sourceLabel}
                totalCount={comments.thread.totalComments}
              />
            </div>
          )}

          <div className="mt-8 pt-4 border-t border-ep-rule flex flex-wrap justify-between items-center gap-4 text-sm">
            <Link className="tu-edicion-back-link mb-0" href={back.href}>
              ← Volver a {back.label}
            </Link>
            <a
              className="underline text-ep-muted hover:text-ep-ink"
              href={article.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              Leer en la web de {article.feedTitle || 'la fuente'} ↗
            </a>
          </div>
        </div>

        <RelatedStories base={base} now={now} stories={relatedStories} />
      </div>

      <ArticleQuickActions commentsHref={commentsHref} showComments={Boolean(commentsHref)} />
    </article>
  )
}
