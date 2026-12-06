'use client'
import { useHeaderTheme } from '@/providers/HeaderTheme'
import { Menu, SearchIcon, User, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import type { Header, Section } from '@/payload-types'
import { siteName } from '@/utilities/editorial'
import { sectionsFromEditionCategories } from '@/utilities/editionSections'

import { AccountPanel, MenuPanel } from './Nav/Panels'
import { SectionStrip } from './Nav/SectionStrip'
import { LINKS, readCookie, SIGNED_IN_HINT } from './Nav/links'

interface HeaderClientProps {
  data: Header
  dateLabel: string
  dateTime: string
  // The season's Panflo beside the wordmark (lib/season.ts); null out of season.
  mark: null | string
  sections: Section[]
  showEditionLink: boolean
}

type Panel = 'account' | 'menu' | null

// A signed-in reader's own sections, asked once per page load (the server renders the house edition's for everyone).
let ownSections: null | Promise<Section[]> = null
const loadOwnSections = () =>
  (ownSections ??= fetch('/tu-edicion/secciones', { credentials: 'same-origin' })
    .then((response) => (response.ok ? response.json() : { categories: [] }))
    .then((body: { categories?: string[] }) => sectionsFromEditionCategories(body.categories ?? []))
    .catch(() => []))

// One row for identity and tools (menu · wordmark · search, account), one scrollable strip for where to read.
// Everything about the account lives in one panel; the full index in the other. Only one is open at a time.
export const HeaderClient: React.FC<HeaderClientProps> = ({
  data,
  dateLabel,
  dateTime,
  mark,
  sections: houseSections,
  showEditionLink,
}) => {
  const [sections, setSections] = useState<Section[]>(houseSections)
  /* Storing the value in a useState to avoid hydration errors */
  const [theme, setTheme] = useState<string | null>(null)
  const [compact, setCompact] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const [signedIn, setSignedIn] = useState(false)
  const compactRef = useRef(false)
  const frameRef = useRef<number | null>(null)
  const headerRef = useRef<HTMLElement>(null)
  const { headerTheme, setHeaderTheme } = useHeaderTheme()
  const pathname = usePathname()

  useEffect(() => {
    setHeaderTheme(null)
    setPanel(null)
    setSignedIn(readCookie(SIGNED_IN_HINT) === '1')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  useEffect(() => {
    if (!signedIn) return setSections(houseSections)
    let live = true
    loadOwnSections().then((own) => live && own.length > 0 && setSections(own))
    return () => {
      live = false
    }
  }, [signedIn, houseSections])

  useEffect(() => {
    if (headerTheme && headerTheme !== theme) setTheme(headerTheme)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerTheme])

  // A panel closes on Escape or a click anywhere outside the header.
  useEffect(() => {
    if (!panel) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null)
    }
    const onClick = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) setPanel(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [panel])

  useEffect(() => {
    const compactAt = 112
    const expandAt = 56

    const updateCompact = () => {
      const shouldCompact = compactRef.current ? window.scrollY > expandAt : window.scrollY > compactAt

      if (shouldCompact !== compactRef.current) {
        compactRef.current = shouldCompact
        setCompact(shouldCompact)
      }
    }

    const scheduleUpdate = () => {
      if (frameRef.current !== null) return

      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null
        updateCompact()
      })
    }

    updateCompact()
    window.addEventListener('scroll', scheduleUpdate, { passive: true })

    return () => {
      window.removeEventListener('scroll', scheduleUpdate)

      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current)
      }
    }
  }, [])

  const toggle = (which: Exclude<Panel, null>) => setPanel((open) => (open === which ? null : which))
  const accounts = showEditionLink

  return (
    <header
      className={compact ? 'site-header is-compact' : 'site-header'}
      ref={headerRef}
      {...(theme ? { 'data-theme': theme } : {})}
    >
      <div className="masthead ep-container">
        <div className="masthead__start">
          <button
            aria-controls="site-menu"
            aria-expanded={panel === 'menu'}
            aria-label={panel === 'menu' ? 'Cerrar menú' : 'Abrir menú'}
            className="icon-button"
            onClick={() => toggle('menu')}
            type="button"
          >
            {panel === 'menu' ? <X aria-hidden size={20} /> : <Menu aria-hidden size={20} />}
          </button>
          <time className="masthead__date" dateTime={dateTime}>
            {dateLabel}
          </time>
        </div>
        <Link className="site-wordmark" href={LINKS.portada}>
          {mark && (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" className="site-wordmark__mark" height={192} src={mark} width={192} />
          )}
          {siteName}
        </Link>
        <div className="masthead__end">
          <Link aria-label="Buscar" className="icon-button" href={LINKS.search}>
            <SearchIcon aria-hidden size={20} />
          </Link>
          {accounts &&
            (signedIn ? (
              <button
                aria-controls="site-account"
                aria-expanded={panel === 'account'}
                aria-label={panel === 'account' ? 'Cerrar tu cuenta' : 'Tu cuenta'}
                className="icon-button icon-button--filled"
                onClick={() => toggle('account')}
                type="button"
              >
                {panel === 'account' ? <X aria-hidden size={18} /> : <User aria-hidden size={18} />}
              </button>
            ) : (
              <a className="button button--small" href={LINKS.signIn}>
                Entrar
              </a>
            ))}
        </div>
      </div>
      <SectionStrip pathname={pathname} sections={sections} signedIn={signedIn} />
      {panel === 'menu' && (
        <MenuPanel
          accounts={accounts}
          extraLinks={data?.navItems || []}
          onNavigate={() => setPanel(null)}
          sections={sections}
          signedIn={signedIn}
        />
      )}
      {panel === 'account' && signedIn && <AccountPanel onNavigate={() => setPanel(null)} pathname={pathname} />}
    </header>
  )
}
