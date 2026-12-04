import Link from 'next/link'
import React from 'react'

import { type EditionBase, StoryCard } from '@/components/Editorial/StoryCard'
import type { Edition } from '@/lib/personalized/ranking'
import { mostRead } from '@/lib/reads'
import { sameSection, sectionHref } from '@/lib/taxonomy'
import { cn } from '@/utilities/ui'

import { EditionSection, layoutFor } from './EditionFront'
import { agreementTitle, conversationTitle, RailList, readTitle } from './Rails'

const SIDE_STORIES = 2
const RAIL_STORIES = 5

// One section of an edition on its own page, built from the same pieces as the Portada: the lead and two side
// stories, a rail with the section's agreement and conversation signals, then the rest of the section.
// Used for the reader's own edition and, signed out, for the house edition.
export function SectionFront({
  base,
  category,
  edition,
  now,
  reads,
}: {
  base: EditionBase
  category: string
  edition: Edition
  now: number
  reads?: Map<string, number>
}) {
  const section = edition.sections.find((s) => sameSection(s.category, category))
  if (!section) return null
  const label = section.category
  const [lead, ...rest] = section.stories
  const side = rest.slice(0, SIDE_STORIES)
  const more = rest.slice(SIDE_STORIES)
  const inSection = <T extends { category: string }>(stories?: T[]) =>
    (stories || []).filter((story) => sameSection(story.category, label))
  const agreement = inSection(edition.corroborated).slice(0, RAIL_STORIES)
  const conversation = inSection(edition.discussed)
    .filter((story) => story.url !== lead?.url)
    .slice(0, RAIL_STORIES)
  const read = reads ? mostRead(edition, reads, { where: (story) => sameSection(story.category, label) }) : []
  const others = edition.sections.filter((s) => s !== section)
  const home = base === '/edicion' ? { href: '/', label: 'Portada' } : { href: '/tu-edicion', label: 'Tu edición' }
  const hasRail = agreement.length > 0 || conversation.length > 0 || read.length > 0

  return (
    <div className="section-page">
      <header className="page-header ep-container">
        <nav aria-label="Ruta" className="breadcrumb">
          <Link href={home.href}>{home.label}</Link>
          <span aria-hidden>›</span>
          <span aria-current="page">{label}</span>
        </nav>
        <h1 className="page-header__title">{label}</h1>
        <p className="page-header__meta">
          {section.stories.length} {section.stories.length === 1 ? 'historia' : 'historias'} de las últimas 24
          horas, {base === '/edicion' ? 'de las fuentes de la redacción' : 'de tus fuentes'}.
        </p>
        {others.length > 0 && (
          <nav aria-label="Otras secciones" className="chip-strip">
            {others.map((other) => (
              <Link href={sectionHref(other.category)} key={other.category}>
                {other.category}
              </Link>
            ))}
          </nav>
        )}
      </header>

      {lead ? (
        <>
          <section
            aria-label={`Portada de ${label}`}
            className={cn('edition-top ep-container', hasRail && 'edition-top--rail')}
          >
            <div className="edition-top__lead">
              <StoryCard base={base} now={now} story={lead} variant="lead" />
            </div>
            {side.length > 0 && (
              <div className="edition-top__side">
                {side.map((story) => (
                  <StoryCard base={base} key={story.url} now={now} showImage={false} story={story} />
                ))}
              </div>
            )}
            {hasRail && (
              <aside aria-label={`Señales de ${label}`} className="edition-top__rail">
                <RailList base={base} kind="read" stories={read} title={readTitle(label)} />
                <RailList base={base} kind="agreement" stories={agreement} title={agreementTitle(base, label)} />
                <RailList base={base} kind="conversation" stories={conversation} title={conversationTitle(label)} />
              </aside>
            )}
          </section>
          {more.length > 0 && (
            <div className="edition-sections ep-container">
              <EditionSection
                base={base}
                layout={layoutFor({ category: label, stories: more }, 1)}
                now={now}
                section={{ category: label, stories: more }}
                title={`Más en ${label}`}
              />
            </div>
          )}
        </>
      ) : (
        <section className="empty-state ep-container">
          <p>No hay historias en {label} en las últimas 24 horas.</p>
        </section>
      )}
    </div>
  )
}
