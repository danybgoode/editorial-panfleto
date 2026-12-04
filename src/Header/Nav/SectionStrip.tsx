'use client'

import Link from 'next/link'
import React from 'react'

import type { Section } from '@/payload-types'
import { MODE_COOKIE } from '@/lib/lector/river'
import { getSectionHref } from '@/utilities/editorial'
import { cn } from '@/utilities/ui'

import { LINKS, readCookie, rememberMode } from './links'

type Active = 'cortes' | 'lector' | 'portada' | 'sources' | `section:${string}` | null

// Which strip item the address belongs to. `/` is whichever reading mode was used last (src/proxy.ts), so the
// cookie decides between Portada and Lector there.
const activeFor = (pathname: string, lectorMode: boolean): Active => {
  if (pathname === '/') return lectorMode ? 'lector' : 'portada'
  if (pathname === '/tu-edicion') return 'portada'
  if (pathname.startsWith('/lector')) return 'lector'
  if (pathname.startsWith('/sections/')) return `section:${pathname.split('/')[2]}`
  if (pathname.startsWith('/fuentes') || pathname.startsWith('/tu-edicion/fuente')) return 'sources'
  if (pathname.startsWith('/cortes')) return 'cortes'
  return null
}

// Where to read, in one line: the reader's front (Portada, or Tu edición when signed in: `/` opens it), the
// Lector, the edition's sections, then the two indexes. Scrolls sideways on a phone, never wraps.
export function SectionStrip({
  pathname,
  sections,
  signedIn,
}: {
  pathname: string
  sections: Section[]
  signedIn: boolean
}) {
  const [lectorMode, setLectorMode] = React.useState(false)
  React.useEffect(() => {
    setLectorMode(readCookie(MODE_COOKIE) === 'lector')
  }, [pathname])
  const active = activeFor(pathname, lectorMode)
  const item = (key: Active, href: string, label: string, onClick?: () => void) => (
    <Link
      aria-current={active === key ? 'page' : undefined}
      className={cn('section-strip__item', active === key && 'is-active')}
      href={href}
      key={String(key)}
      onClick={onClick}
      prefetch={false}
    >
      {label}
    </Link>
  )

  return (
    <nav aria-label="Secciones" className="section-strip">
      <div className="section-strip__inner ep-container">
        {item('portada', LINKS.portada, signedIn ? 'Tu edición' : 'Portada', () => rememberMode('portada'))}
        {item('lector', LINKS.lector, 'Lector', () => rememberMode('lector'))}
        <span aria-hidden className="section-strip__rule" />
        {sections.map((section) => item(`section:${section.slug}`, getSectionHref(section), section.name))}
        <span aria-hidden className="section-strip__rule" />
        {item('sources', signedIn ? LINKS.mySources : LINKS.sources, 'Fuentes')}
        {item('cortes', LINKS.cortes, 'Ediciones del día')}
      </div>
    </nav>
  )
}
